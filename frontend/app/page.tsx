"use client";
import { useEffect, useState, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function Dashboard() {
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<{ role: string, content: string }[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjc21rYm96YUBsam11LmFjLnVrIiwiZXhwIjoxNzg1NzY2OTkwfQ.9LNaLZzvKmGBuS4aLwRCk2ImYxXj40Z9AsN5abat4_Q";

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        const token = TOKEN;
        const response = await fetch("http://localhost:8000/api/v1/dashboard/", {
          headers: {
            "Authorization": `Bearer ${token}`
          }
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        setDashboardData(data);
        setChatHistory([{ role: "ai", content: data.triage_prompt }]);
      } catch (err) {
        console.error("Failed to fetch dashboard:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [chatHistory]);

  const handleSendMessage = async () => {
    if (!chatInput.trim()) return;

    const userMsg = { role: "user", content: chatInput };
    setChatHistory((prev) => [...prev, userMsg]);
    setChatInput("");

    try {
      const response = await fetch("http://localhost:8000/api/v1/dashboard/chat/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${TOKEN}`
        },
        body: JSON.stringify({
          message: chatInput,
          context: dashboardData.triage_prompt
        }),
      });

      const data = await response.json();

      setChatHistory((prev) => [...prev, { role: "ai", content: data.reply }]);
    } catch (e) {
      console.error("Chat failed:", e);
    }
  };

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-gray-200 p-6 flex flex-col">
        <h1 className="text-2xl font-bold text-blue-600 mb-8">FlowStudy</h1>
        <nav className="flex-1 space-y-4">
          <a href="#" className="block px-4 py-2 text-gray-700 bg-blue-50 rounded-lg font-medium">Dashboard</a>
          <a href="#" className="block px-4 py-2 text-gray-500 hover:bg-gray-100 rounded-lg transition">Assignments</a>
          <a href="#" className="block px-4 py-2 text-gray-500 hover:bg-gray-100 rounded-lg transition">Timetable</a>
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-8 overflow-y-auto">
        <header className="mb-8">
          <h2 className="text-3xl font-bold text-gray-900">Welcome back.</h2>
          <p className="text-gray-500 mt-1">Here is your triage report for today.</p>
        </header>

        {loading ? (
          <div className="text-gray-500 animate-pulse">Loading neural context...</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* AI Triage Assistant */}
            <div className="col-span-2 bg-white rounded-xl border border-gray-200 shadow-sm flex flex-col h-[600px]">
              <div className="p-4 border-b border-gray-100 bg-blue-50/50 rounded-t-xl">
                <h3 className="text-lg font-bold text-blue-900 flex items-center gap-2">
                  <span className="bg-blue-600 text-white text-xs px-2 py-1 rounded-md">AI</span>
                  Context Engine Preview
                </h3>
              </div>

              {/* Chat Body */}
              <div className="flex-1 p-6 overflow-y-auto bg-gray-50/50 flex flex-col gap-4">
                {chatHistory.map((msg, index) => {
                  const isLast = index === chatHistory.length - 1;

                  return (
                    <div
                      key={index}
                      ref={isLast ? chatEndRef : null}
                      className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                      <div className={`p-4 rounded-2xl max-w-[85%] shadow-sm prose prose-sm ${msg.role === "user"
                        ? "bg-blue-600 text-white prose-invert prose-headings:text-white prose-a:text-blue-100"
                        : "bg-white border border-gray-200 text-gray-800 prose-headings:text-blue-900 prose-a:text-blue-600 prose-li:marker:text-blue-400"
                        }`}>
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {msg.content}
                        </ReactMarkdown>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-4 border-t border-gray-100">
                <div className="flex gap-3">
                  <textarea
                    rows={1}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && e.shiftKey) {
                        return;
                      }
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder="Ask the AI to adjust your study plan..."
                    className="flex-1 border border-gray-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                  />
                  <button
                    onClick={handleSendMessage}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
                    Send
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Stats */}
            <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm h-[600px] flex flex-col justify-center items-center text-center">
              <h3 className="text-4xl font-bold text-blue-600">{dashboardData?.active_assignments || 0}</h3>
              <p className="text-gray-500 mt-2">Active Assignments</p>

              <div className="w-full h-px bg-gray-100 my-6"></div>

              <h3 className="text-4xl font-bold text-green-500">{dashboardData?.calendar_events?.length || 0}</h3>
              <p className="text-gray-500 mt-2">Upcoming Classes</p>
            </div>

          </div>
        )}
      </main>
    </div>
  );
}