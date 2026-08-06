"use client";
import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";

// The fallback object for unlisted universities
const OTHER_UNIVERSITY = {
  id: "other",
  name: "Other / Not Listed",
  lms_name: "LMS",
  lms_placeholder: "https://your-uni.instructure.com/feeds/...",
  timetable_placeholder: "https://timetable.your-uni.ac.uk/api/..."
};

export default function OnboardingPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [universities, setUniversities] = useState<any[]>([]);
  const [selectedUni, setSelectedUni] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  // Fetch the university list on mount
  useEffect(() => {
    const fetchUniversities = async () => {
      const token = localStorage.getItem("flowstudy_token");
      if (!token) {
        router.push("/login");
        return;
      }

      try {
        const response = await fetch("http://localhost:8000/api/v1/users/universities", {
          headers: { "Authorization": `Bearer ${token}` }
        });

        if (!response.ok) throw new Error("Failed to load universities");

        const data = await response.json();
        setUniversities(data);
      } catch (err) {
        console.error(err);
        setUniversities([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchUniversities();
  }, [router]);

  // Live filter the universities based on the search query
  const filteredUniversities = useMemo(() => {
    const lowerQuery = searchQuery.toLowerCase();
    const filtered = universities.filter(uni =>
      uni.name.toLowerCase().includes(lowerQuery)
    );

    return [...filtered, OTHER_UNIVERSITY];
  }, [searchQuery, universities]);

  const handleCompleteSetup = async () => {
    if (!selectedUni) return;

    const token = localStorage.getItem("flowstudy_token");
    if (!token) return;

    setIsSaving(true);
    setError("");

    try {
      const response = await fetch("http://localhost:8000/api/v1/users/me/university", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          university_name: selectedUni.name
        })
      });

      if (!response.ok) throw new Error("Failed to save your selection");

      // Send users to their new dashboard
      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message);
      setIsSaving(false);
    }
  };

  return (
    <div className="h-screen overflow-y-auto custom-scrollbar bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(236,72,153,0.15),rgba(255,255,255,0))] flex items-center justify-center p-4">
      <div className="max-w-xl w-full bg-slate-900/80 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl p-8 relative overflow-hidden flex flex-col h-[650px]">

        {/* Ambient Glows */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-purple-500/30 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-pink-500/20 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 mb-6 shrink-0">
          <h2 className="text-3xl font-extrabold text-white mb-2">
            Welcome to FlowStudy
          </h2>
          <p className="text-sm text-gray-400">
            Let's set up your command center. Which university do you attend?
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm shrink-0">
            {error}
          </div>
        )}

        {/* Search Bar */}
        <div className="relative z-10 mb-4 shrink-0">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
            <svg className="h-5 w-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <input
            type="text"
            className="w-full bg-black/40 border border-white/10 rounded-xl pl-11 pr-4 py-3.5 text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all"
            placeholder="Search for your university..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Scrollable Selection List */}
        <div className="relative z-10 flex-1 overflow-y-auto pr-2 space-y-2 custom-scrollbar">
          {isLoading ? (
            <div className="flex justify-center items-center h-full">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
            </div>
          ) : (
            filteredUniversities.map((uni) => (
              <button
                key={uni.id || uni.name}
                onClick={() => setSelectedUni(uni)}
                className={`w-full text-left px-5 py-4 rounded-xl border transition-all ${selectedUni?.name === uni.name
                  ? "bg-purple-500/20 border-purple-500/50 shadow-[0_0_15px_rgba(168,85,247,0.15)]"
                  : "bg-white/5 border-white/5 hover:bg-white/10 hover:border-white/10"
                  }`}
              >
                <div className="flex justify-between items-center">
                  <span className={`text-sm font-medium ${selectedUni?.name === uni.name ? "text-purple-300" : "text-gray-300"}`}>
                    {uni.name}
                  </span>
                  {selectedUni?.name === uni.name && (
                    <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Footer Action */}
        <div className="relative z-10 mt-6 pt-6 border-t border-white/10 shrink-0">
          <button
            onClick={handleCompleteSetup}
            disabled={!selectedUni || isSaving}
            className="w-full py-4 bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400 text-white text-sm font-bold rounded-xl shadow-lg transition-all disabled:opacity-50 disabled:grayscale"
          >
            {isSaving ? "Preparing Workspace..." : "Complete Setup"}
          </button>

          {/* Privacy Disclaimer */}
          <div className="mt-5 flex items-start gap-2.5 text-gray-500">
            <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
            <p className="text-xs leading-relaxed">
              Your privacy is guaranteed. We use your selection solely to generate the correct calendar integration parameters for your local dashboard. We never sell your data.
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}