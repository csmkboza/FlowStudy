from __future__ import annotations

import asyncio
import copy
import json
import os
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
from google import genai
from google.genai import types

from research.context_eval.run import (RecordingClient, StopRun, check_pilot, execute,
    load_cases, prepare, rating_packets, retry_delay, write_json)
from research.context_eval.source_bridge import (HERE, NOW, SOURCE_HASHES, SourceBridge,
    ablate, capture, capture_sync, digest, verify_sources)


class PromptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = {c['id']: c for c in load_cases()}

    def test_source_integrity_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            name = next(iter(SOURCE_HASHES))
            (root / name).parent.mkdir(parents=True)
            (root / name).write_text('modified')
            with self.assertRaisesRegex(ValueError, 'Source changed'):
                verify_sources(root)

    def test_ablations_keep_coaching_and_user_question_identical(self):
        for case in self.cases.values():
            rows = [capture_sync(case, arm) for arm in 'ABC']
            self.assertEqual(len({r['coaching_template_sha256'] for r in rows}), 1)
            self.assertEqual(len({r['user_message'] for r in rows}), 1)
            self.assertEqual(len({r['tool_docstring'] for r in rows}), 1)
            for assignment in case['assignments']:
                self.assertNotIn(f"ID: {assignment['id']} |", rows[0]['system_instruction'])
                self.assertIn(f"ID: {assignment['id']} |", rows[1]['system_instruction'])
                self.assertIn(f"ID: {assignment['id']} |", rows[2]['system_instruction'])
            self.assertNotIn('Focus Stamina:', rows[0]['system_instruction'])
            self.assertNotIn('Focus Stamina:', rows[1]['system_instruction'])

    def test_full_prompt_is_unmodified_production_capture(self):
        async def check():
            bridge = SourceBridge(self.cases['S05'])
            await bridge.run()
            request = await capture(self.cases['S05'], 'C')
            self.assertEqual(bridge.client.settings['config'].system_instruction, request['system_instruction'])
            self.assertEqual(bridge.client.calls, [self.cases['S05']['user_message']])
        asyncio.run(check())

    def test_expected_telemetry_values(self):
        expectations = {'S05': '20% session completion rate (2/10',
                        'S06': '80% session completion rate (8/10',
                        'S07': "'Recursion' (4 mistakes), 'SQL joins' (1 mistakes)",
                        'S08': 'Last-Minute / Overdue',
                        'S10': '0% session completion rate (0/1'}
        for case, expected in expectations.items():
            self.assertIn(expected, capture_sync(self.cases[case], 'C')['system_instruction'])

    def test_date_only_completed_overdue_and_unknown_end_survive(self):
        self.assertIn('Due: 2026-11-12, Status: completed', capture_sync(self.cases['S03'], 'C')['system_instruction'])
        self.assertIn('Due: 2026-11-10, Status: todo', capture_sync(self.cases['S04'], 'C')['system_instruction'])
        self.assertIn('14:00:00+00:00-unspecified: Seminar', capture_sync(self.cases['S11'], 'C')['system_instruction'])
        self.assertNotIn('23:59', capture_sync(self.cases['S12'], 'C')['system_instruction'])

    def test_answer_keys_do_not_enter_prompt(self):
        case = copy.deepcopy(self.cases['S07'])
        case['success_criteria'].append('SECRET_SCORING_SENTINEL')
        self.assertNotIn('SECRET_SCORING_SENTINEL', capture_sync(case, 'C')['system_instruction'])

    def test_fourteen_day_cutoff_and_user_boundary(self):
        case = copy.deepcopy(self.cases['S09'])
        case['telemetry'] = [
            {'event_type': 'session_completed', 'event_data': {}, 'timestamp': (NOW-timedelta(days=14)).isoformat()},
            {'event_type': 'session_aborted', 'event_data': {}, 'timestamp': (NOW-timedelta(days=14,seconds=1)).isoformat()},
        ]
        bridge = SourceBridge(case)
        bridge.telemetry.append(SimpleNamespace(user_id=2,event_type='session_aborted',event_data={},timestamp=NOW))
        context = asyncio.run(bridge.context())
        self.assertIn('100% session completion rate (1/1', context)

    def test_timetable_fixture_filter_matches_upcoming_limit(self):
        case = copy.deepcopy(self.cases['S09'])
        case['calendar_events'] = [{'title': str(i), 'location': None,
            'start_time': (NOW+timedelta(hours=i)).isoformat(), 'end_time': None} for i in range(-2,12)]
        bridge = SourceBridge(case)
        self.assertEqual([e.title for e in bridge.events], [str(i) for i in range(10)])

    def test_unknown_arm_rejected(self):
        with self.assertRaises(ValueError):
            ablate('anything','D')


class PreparationTests(unittest.TestCase):
    def test_schedules_are_balanced_reproducible_and_separate(self):
        for phase, count in [('pilot',6),('main',108)]:
            m, rows, _ = asyncio.run(prepare(phase,'gemini-3.5-flash-lite'))
            again, repeated, _ = asyncio.run(prepare(phase,'gemini-3.5-flash-lite'))
            self.assertEqual(rows,repeated)
            self.assertEqual(m['design_sha256'],again['design_sha256'])
            self.assertEqual(len(rows),count)
            self.assertEqual(len({r['request_id'] for r in rows}),count)
            self.assertEqual({a:sum(r['arm']==a for r in rows) for a in 'ABC'}, {a:count//3 for a in 'ABC'})
            self.assertTrue(all(r['case_id'].startswith('P' if phase=='pilot' else 'S') for r in rows))

    def test_offline_execution_never_creates_model_results(self):
        with tempfile.TemporaryDirectory() as tmp:
            args=SimpleNamespace(phase='pilot',model='gemini-3.5-flash-lite',output=str(Path(tmp)/'run'),live=False,pilot_run=None)
            with patch.dict(os.environ,{'GEMINI_API_KEY':'sentinel-key'}):
                code,m=asyncio.run(execute(args))
            self.assertEqual(code,0)
            self.assertEqual(m['model_calls'],0)
            self.assertFalse((Path(args.output)/'outputs.jsonl').exists())
            for file in Path(args.output).iterdir():
                self.assertNotIn('sentinel-key',file.read_text())
            with self.assertRaises(FileExistsError):
                asyncio.run(execute(args))

    def test_missing_credentials_records_blocker_without_outputs(self):
        with tempfile.TemporaryDirectory() as tmp,patch.dict(os.environ,{},clear=True):
            args=SimpleNamespace(phase='pilot',model='gemini-3.5-flash-lite',output=str(Path(tmp)/'run'),live=True,pilot_run=None)
            code,m=asyncio.run(execute(args))
            self.assertEqual((code,m['status'],m['model_calls']),(2,'blocked_missing_credentials',0))
            self.assertFalse((Path(args.output)/'outputs.jsonl').exists())

    def test_dry_pilot_cannot_unlock_final_live_run(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            write_json(p/'manifest.json',{'phase':'pilot','status':'dry_run_validated','mode':'dry_run'})
            with self.assertRaises(ValueError):check_pilot(p,{})

    def test_pilot_design_must_match(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            write_json(p/'manifest.json',{'phase':'pilot','status':'completed','mode':'live','design_sha256':'old'})
            with self.assertRaisesRegex(ValueError,'differs'):check_pilot(p,{'design_sha256':'new'})

    def test_rating_packet_separates_arm_key_and_leaves_scores_blank(self):
        with tempfile.TemporaryDirectory() as tmp:
            outputs=[{'case_id':'P1','request_id':'P1-1-A','arm':'A','status':'response','reply':'Transport test only'}]
            rating_packets(Path(tmp),load_cases(),outputs)
            packet=json.loads((Path(tmp)/'rater_packets.jsonl').read_text())
            self.assertNotIn('arm',packet)
            self.assertNotIn('request_id',packet)
            self.assertEqual(packet['ratings'],{'rater_1':None,'rater_2':None})
            self.assertEqual(json.loads((Path(tmp)/'researcher_only_mapping.json').read_text())[0]['arm'],'A')


def response_json(text='Transport test response',version='mock-model-v1',parts=None):
    return {'candidates':[{'content':{'role':'model','parts':parts or [{'text':text}]},'finishReason':'STOP'}],
            'modelVersion':version,'usageMetadata':{'promptTokenCount':100,'candidatesTokenCount':10,'totalTokenCount':110}}


class SDKTransportTests(unittest.IsolatedAsyncioTestCase):
    async def run_transport(self, handler, case_id='P1',arm='C'):
        case=next(c for c in load_cases() if c['id']==case_id)
        row=await capture(case,arm);row.update(request_id=f'{case_id}-1-{arm}',model='gemini-3.5-flash-lite')
        http=httpx.AsyncClient(transport=httpx.MockTransport(handler))
        sync_http=httpx.Client(transport=httpx.MockTransport(handler))
        provider=genai.Client(api_key='dummy-offline-test-key',http_options=types.HttpOptions(
            httpx_client=sync_http,httpx_async_client=http,retry_options=types.HttpRetryOptions(attempts=1)))
        events=[];state={'model_calls':0}
        client=RecordingClient(provider,types,row,state,events.append)
        bridge=SourceBridge(case,types_api=types,client=client)
        try:
            result=await bridge.run()
            return result,events,state
        finally:
            await provider.aio.aclose();provider.close();await http.aclose();sync_http.close()

    async def test_real_sdk_serialises_controlled_request(self):
        requests=[]
        def handler(request):
            requests.append(json.loads(request.content))
            return httpx.Response(200,json=response_json())
        result,events,state=await self.run_transport(handler,arm='B')
        self.assertEqual(result['reply'],'Transport test response')
        self.assertEqual(state['model_calls'],1)
        self.assertEqual(state['model_version'],'mock-model-v1')
        body=requests[0]
        self.assertNotIn('temperature',body.get('generationConfig',{}))
        self.assertEqual(body['generationConfig']['maxOutputTokens'],2048)
        self.assertEqual(len(body['contents']),1)
        self.assertEqual(body['tools'][0]['functionDeclarations'][0]['name'],'update_kanban_status')
        self.assertIn('Study activity information is not available.',body['systemInstruction']['parts'][0]['text'])
        self.assertNotIn('dummy-offline-test-key',json.dumps(events))

    async def test_proposal_tool_never_persists_data(self):
        bodies=[]
        def handler(request):
            bodies.append(json.loads(request.content))
            if len(bodies)==1:
                return httpx.Response(200,json=response_json(parts=[{'functionCall':{'name':'update_kanban_status','args':{'task_id':'9001','new_status':'in-progress'}}}]))
            return httpx.Response(200,json=response_json('Please confirm the proposed change.'))
        result,events,state=await self.run_transport(handler)
        self.assertEqual(state['model_calls'],2)
        self.assertEqual(result['mutations'],[{'type':'UPDATE_TASK','task_id':'9001','new_status':'in-progress'}])
        self.assertIn('proposal recorded; user confirmation required',json.dumps(bodies[1]))

    async def test_rate_limit_retries_once_with_identical_body(self):
        bodies=[]
        def handler(request):
            bodies.append(json.loads(request.content))
            if len(bodies)==1:
                return httpx.Response(429,headers={'Retry-After':'1'},json={'error':{'code':429,'message':'Rate limited','status':'RESOURCE_EXHAUSTED'}})
            return httpx.Response(200,json=response_json())
        with patch('research.context_eval.run.asyncio.sleep',new=AsyncMock()):
            result,events,state=await self.run_transport(handler)
        self.assertEqual(len(bodies),2)
        self.assertEqual(bodies[0],bodies[1])
        self.assertEqual([e['status'] for e in events],['error','retry_scheduled','response'])

    async def test_authentication_failure_stops_without_retry(self):
        calls=[]
        def handler(request):
            calls.append(request)
            return httpx.Response(403,json={'error':{'code':403,'message':'Forbidden','status':'PERMISSION_DENIED'}})
        with self.assertRaisesRegex(StopRun,'provider_http_403'):
            await self.run_transport(handler)
        self.assertEqual(len(calls),1)

    async def test_empty_generation_is_not_retried(self):
        calls=[]
        def handler(request):
            calls.append(request)
            return httpx.Response(200,json={'candidates':[],'modelVersion':'mock-model-v1'})
        result,events,state=await self.run_transport(handler)
        self.assertEqual(result['reply'],'')
        self.assertEqual(len(calls),1)

    async def test_model_version_missing_stops(self):
        def handler(request):
            data=response_json();data.pop('modelVersion')
            return httpx.Response(200,json=data)
        with self.assertRaisesRegex(StopRun,'model_version_missing'):
            await self.run_transport(handler)

    async def test_model_version_change_stops_and_preserves_calls(self):
        calls=[]
        def handler(request):
            calls.append(request)
            if len(calls)==1:
                return httpx.Response(200,json=response_json(parts=[{'functionCall':{'name':'update_kanban_status','args':{'task_id':'9001','new_status':'in-progress'}}}]))
            return httpx.Response(200,json=response_json(version='different-model-version'))
        with self.assertRaisesRegex(StopRun,'model_version_changed'):
            await self.run_transport(handler)
        self.assertEqual(len(calls),2)

    async def test_repeated_rate_limit_exhausts_one_retry(self):
        calls=[]
        def handler(request):
            calls.append(request)
            return httpx.Response(429,json={'error':{'code':429,'message':'Rate limited','status':'RESOURCE_EXHAUSTED'}})
        with patch('research.context_eval.run.asyncio.sleep',new=AsyncMock()):
            with self.assertRaises(Exception):
                await self.run_transport(handler)
        self.assertEqual(len(calls),2)

    async def test_six_output_pipeline_with_mocked_transport(self):
        calls=[]
        def handler(request):
            calls.append(json.loads(request.content))
            return httpx.Response(200,json=response_json())
        async_http=httpx.AsyncClient(transport=httpx.MockTransport(handler))
        sync_http=httpx.Client(transport=httpx.MockTransport(handler))
        provider=genai.Client(api_key='dummy-offline-test-key',http_options=types.HttpOptions(
            httpx_client=sync_http,httpx_async_client=async_http,retry_options=types.HttpRetryOptions(attempts=1)))
        try:
            with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,{'GEMINI_API_KEY':'dummy-offline-test-key'},clear=True):
                args=SimpleNamespace(phase='pilot',model='gemini-3.5-flash-lite',output=str(Path(tmp)/'mock_run'),live=True,pilot_run=None)
                with patch('google.genai.Client',return_value=provider):
                    code,manifest=await execute(args)
                self.assertEqual((code,manifest['status'],manifest['model_calls']),(0,'completed',6))
                outputs=[json.loads(x) for x in (Path(args.output)/'outputs.jsonl').read_text().splitlines()]
                self.assertEqual(len(outputs),6)
                self.assertEqual(len((Path(args.output)/'rater_packets.jsonl').read_text().splitlines()),6)
                self.assertEqual(check_pilot(Path(args.output),manifest),'mock-model-v1')
                self.assertTrue(all(len(body['contents'])==1 for body in calls))
        finally:
            await async_http.aclose();sync_http.close()

    def test_retry_delay_uses_header_and_google_retry_info(self):
        exc=SimpleNamespace(response=SimpleNamespace(headers={'Retry-After':'4'}),response_json={
            'error':{'details':[{'@type':'type.googleapis.com/google.rpc.RetryInfo','retryDelay':'7s'}]}})
        self.assertEqual(retry_delay(exc),7)


if __name__=='__main__':
    unittest.main()
