"use client";
import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { DEGREE_TYPES, normalizeProgramCourse, PROGRAM_SUBJECTS } from "../../lib/programCourse";

// Define strict typing for the University object
type UniversityOption = {
  id: string;
  name: string;
  lms_name?: string;
  lms_placeholder?: string;
  timetable_placeholder?: string;
};

// The fallback object for unlisted universities
const OTHER_UNIVERSITY: UniversityOption = {
  id: "other",
  name: "Other / Not Listed",
  lms_name: "LMS",
  lms_placeholder: "https://your-uni.instructure.com/feeds/...",
  timetable_placeholder: "https://timetable.your-uni.ac.uk/api/..."
};

export default function OnboardingPage() {
  const router = useRouter();
  
  // App States
  const [searchQuery, setSearchQuery] = useState("");
  const [universities, setUniversities] = useState<UniversityOption[]>([]);
  const [selectedUni, setSelectedUni] = useState<UniversityOption | null>(null);
  
  // New Course/Degree States
  const [degreeType, setDegreeType] = useState("");
  const [courseName, setCourseName] = useState("");
  const [showCourseSuggestions, setShowCourseSuggestions] = useState(false);
  
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  // Fetch the university list on mount
  useEffect(() => {
    const fetchUniversities = async () => {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      if (!token) {
        router.push("/login");
        return;
      }

      try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/universities`, {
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

  // Live filter standard subjects
  const filteredSubjects = useMemo(() => {
    if (!courseName) return [];
    return PROGRAM_SUBJECTS.filter(subject => 
      subject.toLowerCase().includes(courseName.toLowerCase())
    );
  }, [courseName]);

  const handleSubjectSelect = (subject: string) => {
    setCourseName(subject);
    setShowCourseSuggestions(false);
  };

  const handleCompleteSetup = async () => {
    if (!selectedUni || !degreeType || !courseName.trim()) return;

    const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
    if (!token) return;

    setIsSaving(true);
    setError("");

    try {
      // 1. Save University
      const uniRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me/university`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          university_name: selectedUni.name
        })
      });

      if (!uniRes.ok) throw new Error("Failed to save your university selection");

      // 2. Save Normalized Course & Sync Theme
      const currentTheme = localStorage.getItem('flowstudy_theme') || 'default';
      const normalizedCourse = normalizeProgramCourse(degreeType, courseName);
      
      const profileRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/settings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ 
          course: normalizedCourse,
          theme: currentTheme 
        })
      });

      if (!profileRes.ok) throw new Error("Failed to finalize workspace settings");

      // Send users to their new dashboard
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
      setIsSaving(false);
    }
  };

  return (
    <div className="h-screen overflow-y-auto custom-scrollbar bg-theme-main flex items-center justify-center p-4 relative overflow-hidden transition-colors duration-500">
      
      <div className="theme-effect-bg"></div>
      
      <div className="absolute top-1/4 right-1/4 w-[500px] h-[500px] bg-theme-primary/10 rounded-full blur-[120px] pointer-events-none -z-10"></div>
      <div className="absolute bottom-1/4 left-1/4 w-[400px] h-[400px] bg-theme-primary/5 rounded-full blur-[100px] pointer-events-none -z-10"></div>

      <div className="max-w-xl w-full glass-panel p-8 relative flex flex-col h-[750px] overflow-hidden animate-fade-in-up">

        <div className="relative z-10 mb-6 shrink-0 text-center md:text-left">
          <h2 className="text-3xl font-extrabold text-theme-text tracking-tight mb-2">
            Welcome to FlowStudy
          </h2>
          <p className="text-sm text-theme-muted font-medium">
            Let&apos;s construct your command center. Tell us what and where you study.
          </p>
        </div>

        {error && (
          <div className="mb-4 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-sm font-medium shrink-0 flex items-start gap-3 animate-fade-in-up">
            <svg className="w-5 h-5 text-red-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            {error}
          </div>
        )}

        <div className="relative z-10 flex-1 flex flex-col gap-6 min-h-0 overflow-hidden">
          
          {/* Degree & Subject Inputs */}
          <div className="shrink-0 flex flex-col sm:flex-row gap-4">
            
            {/* Degree Type Dropdown */}
            <div className="w-full sm:w-1/3">
              <label className="block text-xs font-bold text-theme-muted uppercase tracking-wider mb-2">Level</label>
              <div className="relative">
                <select
                  value={degreeType}
                  onChange={(e) => setDegreeType(e.target.value)}
                  className="w-full appearance-none bg-black/20 border border-theme-border rounded-xl px-4 py-3.5 pr-11 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner cursor-pointer"
                  required
                >
                  <option value="" disabled className="bg-theme-main text-theme-muted">Select...</option>
                  {DEGREE_TYPES.map(deg => (
                    <option key={deg} value={deg} className="bg-theme-main text-theme-text">{deg}</option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-4 text-theme-muted">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg>
                </div>
              </div>
            </div>

            {/* Subject Autocomplete Input */}
            <div
              className="w-full sm:w-2/3 relative"
              onBlur={(e) => {
                const nextFocusedElement = e.relatedTarget;
                if (
                  !(nextFocusedElement instanceof Node) ||
                  !e.currentTarget.contains(nextFocusedElement)
                ) {
                  setShowCourseSuggestions(false);
                }
              }}
            >
              <label className="block text-xs font-bold text-theme-muted uppercase tracking-wider mb-2">Subject</label>
              <input
                type="text"
                required
                value={courseName}
                onChange={(e) => {
                  setCourseName(e.target.value);
                  setShowCourseSuggestions(true);
                }}
                onFocus={() => setShowCourseSuggestions(true)}
                className="w-full bg-black/20 border border-theme-border rounded-xl px-4 py-3.5 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner relative z-20"
                placeholder="Specify your field of study..."
              />
              
              {/* Autocomplete Dropdown Menu */}
              {showCourseSuggestions && courseName.length > 0 && filteredSubjects.length > 0 && (
                <div className="absolute z-50 left-0 right-0 mt-2 max-h-48 overflow-y-auto custom-scrollbar border border-theme-border rounded-xl p-2 bg-theme-panel backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.5)]">
                  {filteredSubjects.map(subject => (
                    <button
                      type="button"
                      key={subject}
                      onMouseDown={(e) => e.preventDefault()}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        handleSubjectSelect(subject);
                        setShowCourseSuggestions(true);
                      }}
                      className="w-full text-left px-4 py-3 rounded-lg text-sm font-semibold text-theme-text hover:bg-theme-primary/20 hover:text-theme-primary transition-colors border border-transparent hover:border-theme-primary/30"
                    >
                      {subject}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <label className="block text-xs font-bold text-theme-muted uppercase tracking-wider mb-2">University</label>
            
            {/* Search Bar */}
            <div className="relative mb-3 shrink-0">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <svg className="h-5 w-5 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <input
                type="text"
                className="w-full bg-black/20 border border-theme-border rounded-xl pl-11 pr-4 py-3 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner"
                placeholder="Search for your university..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Scrollable Selection List */}
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-2 space-y-2 custom-scrollbar border border-theme-border rounded-xl p-2 bg-black/10 shadow-inner">
              {isLoading ? (
                <div className="flex justify-center items-center h-full">
                  <div className="animate-spin rounded-full h-8 w-8 border-2 border-theme-primary/30 border-t-theme-primary"></div>
                </div>
              ) : (
                filteredUniversities.map((uni) => (
                  <button
                    key={uni.id || uni.name}
                    onClick={() => setSelectedUni(uni)}
                    className={`w-full text-left px-5 py-4 rounded-xl border transition-all duration-200 active:scale-[0.98] ${selectedUni?.name === uni.name
                      ? "bg-theme-primary/20 border-theme-primary/50 shadow-xp-glow"
                      : "bg-black/20 border-theme-border hover:border-theme-primary/50"
                      }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className={`text-sm font-semibold ${selectedUni?.name === uni.name ? "text-theme-text" : "text-theme-muted"}`}>
                        {uni.name}
                      </span>
                      {selectedUni?.name === uni.name && (
                        <svg className="w-5 h-5 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Footer Action */}
        <div className="relative z-10 mt-6 pt-6 border-t border-theme-border shrink-0">
          <button
            onClick={handleCompleteSetup}
            disabled={!selectedUni || !degreeType || !courseName.trim() || isSaving}
            className="w-full py-4 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all disabled:opacity-50 disabled:grayscale active:scale-[0.98] flex justify-center items-center gap-2"
          >
             {isSaving ? (
              <>
                <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin opacity-80"></span>
                Preparing Workspace...
              </>
            ) : "Complete Setup"}
          </button>

          {/* Privacy Disclaimer */}
          <div className="mt-5 flex items-start gap-2.5 text-theme-muted">
            <svg className="w-4 h-4 shrink-0 mt-0.5 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
            <p className="text-[11px] leading-relaxed font-medium text-theme-muted">
              Your privacy is guaranteed. We use your selection solely to improve your personalized experience. We never sell your data.
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}