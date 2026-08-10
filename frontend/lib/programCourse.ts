export const PROGRAM_SUBJECTS = [
  "Architecture", "Biology", "Business Administration", "Chemistry",
  "Computer Science", "Design", "Economics", "Engineering",
  "English Literature", "History", "History of Art", "Law",
  "Mathematics", "Medicine", "Nursing", "Physics", "Psychology", "Sociology"
];

export const DEGREE_TYPES = [
  "BSc", "BA", "BEng", "LLB", "MBChB", "MSc", "MA", "MEng", "LLM", "PhD", "Foundation", "Other"
];

export type ProgramCourseParts = {
  degreeType: string;
  courseName: string;
};

export const parseProgramCourse = (value: string): ProgramCourseParts => {
  const trimmedValue = value.trim();
  const matchedDegree = DEGREE_TYPES.find((degree) =>
    trimmedValue.toLowerCase().startsWith(`${degree.toLowerCase()} `) || trimmedValue.toLowerCase() === degree.toLowerCase()
  );

  if (!matchedDegree) {
    return { degreeType: "", courseName: trimmedValue };
  }

  return {
    degreeType: matchedDegree,
    courseName: trimmedValue.slice(matchedDegree.length).trim()
  };
};

export const normalizeProgramCourse = (degreeType: string, courseName: string): string =>
  `${degreeType} ${courseName.trim()}`.trim();