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
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjc21rYm96YUBsam11LmFjLnVrIiwiZXhwIjoxNzg1ODM0MzE1fQ.MmZHqnO6qh7yVZwdkZ0TbSirEldJUYeky5Le2bSY6Bk";

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        const token = TOKEN;
        // --- 1. Fetch Dashboard Data ---
        const dashResponse = await fetch("http://localhost:8000/api/v1/dashboard/", {
          headers: { "Authorization": `Bearer ${token}` }
        });

        if (!dashResponse.ok) {
          throw new Error(`HTTP error! status: ${dashResponse.status}`);
        }
        const data = await dashResponse.json();
        setDashboardData(data);

        // --- 2. Fetch Chat History ---
        try {
          const historyResponse = await fetch("http://localhost:8000/api/v1/dashboard/chat/history", {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${TOKEN}`
            }
          });

          if (historyResponse.ok) {
            const historyData = await historyResponse.json();

            if (historyData.length > 0) {
              setChatHistory(historyData);
            } else {
              setChatHistory([{ role: "ai", content: data.triage_prompt }]);
            }
          }
        } catch (err) {
          console.error("Failed to fetch chat history:", err);
          setChatHistory([{ role: "ai", content: data.triage_prompt }]);
        }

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

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setChatInput(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim() || isChatLoading) return;

    const userMsg = { role: "user", content: chatInput };
    setChatHistory((prev) => [...prev, userMsg]);
    setChatInput("");
    setIsChatLoading(true);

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
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleMarkAsDone = async (assignmentId: number) => {
    try {
      const response = await fetch(`http://localhost:8000/api/v1/dashboard/assignments/${assignmentId}/complete`, {
        method: "PATCH",
        headers: { "Authorization": `Bearer ${TOKEN}` }
      });

      if (response.ok) {
        // Optimistically update the dashboard data
        setDashboardData((prev: any) => ({
          ...prev,
          upcoming_deadlines: prev.upcoming_deadlines.filter((a: any) => a.id !== assignmentId),
          active_assignments: prev.active_assignments - 1,
          completed_assignments: prev.completed_assignments + 1,
        }));
      }
    } catch (error) {
      console.error("Failed to mark assignment as done:", error);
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

                {isChatLoading && (
                  <div className="flex justify-start">
                    <div className="p-4 rounded-2xl shadow-sm bg-white border border-gray-200 rounded-tl-none flex gap-1.5 items-center h-[52px]">
                      <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></span>
                      <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }}></span>
                      <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }}></span>
                    </div>
                  </div>
                )}

                {isChatLoading && <div ref={chatEndRef} />}

              </div>

              <div className="p-4 border-t border-gray-100">
                <div className="flex gap-3">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={chatInput}
                    disabled={isChatLoading}
                    onChange={handleInput}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                        if (textareaRef.current) {
                          textareaRef.current.style.height = "auto";
                        }
                      }
                    }}
                    placeholder="Ask the AI to adjust your study plan..."
                    className="flex-1 border border-gray-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none max-h-32 overflow-y-auto disabled:opacity-50 disabled:bg-gray-100"
                  />
                  <button
                    onClick={handleSendMessage}
                    disabled={isChatLoading}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Send
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Stats & Deadlines */}
            <div className="flex flex-col gap-6 h-[600px]">

              {/* Top Card: Quick Stats */}
              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm flex gap-6 justify-around items-center text-center">
                <div>
                  <h3 className="text-3xl font-bold text-blue-600">{dashboardData?.active_assignments || 0}</h3>
                  <p className="text-xs text-gray-500 mt-1 uppercase tracking-wider font-semibold">Assignments</p>
                </div>
                <div className="w-px h-12 bg-gray-200"></div>
                <div>
                  <h3 className="text-3xl font-bold text-green-500">{dashboardData?.calendar_events?.length || 0}</h3>
                  <p className="text-xs text-gray-500 mt-1 uppercase tracking-wider font-semibold">Classes</p>
                </div>
              </div>

              {/* Bottom Card: Canvas Deadlines */}
              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm flex-1 flex flex-col min-h-0">
                <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center justify-between">
                  Upcoming Deadlines
                  <span className="bg-blue-100 text-blue-700 text-xs px-2 py-1 rounded-full font-medium">
                    Canvas Sync
                  </span>
                </h3>

                <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                  {dashboardData?.upcoming_deadlines?.length > 0 ? (
                    <ul className="space-y-4">
                      {dashboardData.upcoming_deadlines.map((assignment: any, idx: number) => {
                        const dueDate = new Date(assignment.deadline);
                        const isOverdue = dueDate < new Date();

                        return (
                          <li key={idx} className="p-4 bg-gray-50 hover:bg-gray-100 transition-colors rounded-xl border border-gray-100 shadow-sm flex justify-between items-center group">
                            <div>
                              <h4 className="font-semibold text-gray-800 text-sm leading-snug">{assignment.title}</h4>
                              <p className="text-xs text-gray-500 mt-1.5">{assignment.module}</p>

                              <div className="mt-3 flex items-center justify-between">
                                <span className={`inline-flex items-center px-2 py-1 text-xs font-medium rounded-md ${isOverdue ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-700"
                                  }`}>
                                  {isOverdue ? "Overdue: " : "Due: "}
                                  {dueDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                                </span>
                              </div>
                            </div>

                            <button
                              onClick={() => handleMarkAsDone(assignment.id)}
                              className="opacity-0 group-hover:opacity-100 transition-opacity bg-white hover:bg-green-50 border border-gray-200 hover:border-green-300 text-gray-400 hover:text-green-600 p-2 rounded-lg"
                              title="Mark as done"
                            >
                              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                              </svg>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-gray-400 space-y-3">
                      <svg className="w-12 h-12 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <p className="text-sm font-medium">No upcoming deadlines!</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

          </div>
        )}
      </main>
    </div>
  );
}