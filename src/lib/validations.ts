import { z } from "zod";

const email = z.string().trim().toLowerCase().email("Enter a valid email address.");
const password = z.string().min(8, "Password must be at least 8 characters.").max(128);
const name = z.string().trim().min(2, "Name must be at least 2 characters.").max(80);

export const registerSchema = z.object({
  name,
  email,
  password,
  role: z.enum(["DEVELOPER", "RECRUITER"]).default("DEVELOPER"),
});

export const loginSchema = z.object({ email, password });

export const onboardingSchema = z.object({
  languages: z.array(z.string()).min(1, "Select at least one language."),
  skillLevel: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
  interests: z.array(z.string()).min(1, "Select at least one interest."),
  goals: z.string().trim().min(3).max(500),
  preferredLanguage: z.string().min(1),
  careerGoal: z.enum(["INTERNSHIP", "PLACEMENT", "OPEN_SOURCE", "PERSONAL_DEVELOPMENT"]),
});

export const projectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  language: z.string().min(1),
  description: z.string().max(500).optional(),
  files: z.array(z.object({ path: z.string().min(1), content: z.string(), language: z.string() })).optional(),
});

export const executeSchema = z.object({
  code: z.string().min(1, "Write some code first.").max(100_000),
  language: z.string().min(1),
  input: z.string().max(20_000).default(""),
  timeout: z.number().int().min(100).max(10000).default(3000),
});

export const customProblemSchema = z.object({
  title: z.string().trim().min(3).max(160),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]),
  statement: z.string().trim().min(20).max(10000),
  inputFormat: z.string().max(2000).optional(),
  outputFormat: z.string().max(2000).optional(),
  constraints: z.string().max(2000).optional(),
  topics: z.array(z.string()).min(1).max(8),
  examples: z.string().max(4000).optional(),
  testCases: z.array(z.object({ input: z.string(), output: z.string(), hidden: z.boolean().default(false) })).min(1).max(20),
});

export const submissionSchema = z.object({
  problemId: z.string().min(1),
  code: z.string().min(1).max(100_000),
  language: z.string().min(1),
  timeout: z.number().int().min(100).max(10000).default(3000),
});

export const repositorySchema = z.object({
  name: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dots, dashes or underscores."),
  description: z.string().max(300).optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]).default("PRIVATE"),
  initReadme: z.boolean().default(true),
  license: z.string().default("NONE"),
  gitignore: z.string().default("NONE"),
});

export const repoFileSchema = z.object({
  path: z.string().trim().min(1).max(300).regex(/^[^\0]+$/, "Invalid path."),
  content: z.string().max(200_000).default(""),
});

export const commitSchema = z.object({
  message: z.string().trim().min(1).max(200),
  branch: z.string().min(1).default("main"),
});

export const branchSchema = z.object({
  name: z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9._\/-]+$/),
  from: z.string().optional(),
  action: z.enum(["CREATE", "SWITCH", "MERGE", "DELETE"]).default("CREATE"),
});

export const issueSchema = z.object({
  title: z.string().trim().min(2).max(200),
  body: z.string().max(10_000).optional(),
  labels: z.array(z.string()).default([]),
  assigneeId: z.string().optional(),
});

export const pullSchema = z.object({
  title: z.string().trim().min(2).max(200),
  body: z.string().max(10_000).optional(),
  sourceBranch: z.string().min(1),
  targetBranch: z.string().min(1),
});

export const postSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  type: z.enum(["POST", "ACHIEVEMENT", "PROJECT", "RESOURCE"]).default("POST"),
  resourceUrl: z.string().url().optional().or(z.literal("")),
});

export const profileSchema = z.object({
  headline: z.string().max(160).optional(),
  about: z.string().max(4000).optional(),
  location: z.string().max(120).optional(),
  website: z.string().max(300).optional(),
  github: z.string().max(300).optional(),
  linkedin: z.string().max(300).optional(),
  skills: z.array(z.string()).optional(),
  languages: z.array(z.string()).optional(),
  education: z.array(z.object({ school: z.string(), degree: z.string(), years: z.string() })).optional(),
  experience: z.array(z.object({ company: z.string(), role: z.string(), years: z.string(), description: z.string() })).optional(),
  certificates: z.array(z.object({ title: z.string(), issuer: z.string(), url: z.string() })).optional(),
  showcase: z.array(z.object({ title: z.string(), url: z.string(), description: z.string() })).optional(),
  isPublic: z.boolean().optional(),
});

export const jobSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(20).max(10000),
  skills: z.array(z.string()).default([]),
  location: z.string().max(160).optional(),
  type: z.enum(["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT", "REMOTE"]).default("FULL_TIME"),
  experience: z.string().max(80).optional(),
  salary: z.string().max(80).optional(),
  externalUrl: z.string().url().optional().or(z.literal("")),
  companyId: z.string().optional(),
  verified: z.boolean().default(false),
});

export const applicationSchema = z.object({
  coverLetter: z.string().max(3000).optional(),
});

export const companySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(2000).optional(),
  website: z.string().max(300).optional(),
});

export const aiSchema = z.object({
  mode: z.enum(["ASK", "EXPLAIN", "DEBUG", "REVIEW", "CONCEPT", "HINT", "GENERATE", "EDGE_CASES"]),
  code: z.string().max(50000).default(""),
  selection: z.string().max(20000).default(""),
  question: z.string().trim().min(2).max(2000),
  language: z.string().default("javascript"),
  hintLevel: z.number().int().min(1).max(3).default(1),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().max(4000),
  })).max(12).default([]),
});

export const goalSchema = z.object({
  text: z.string().trim().min(3).max(300),
  targetDate: z.string().optional(),
});

export const accountSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: email.optional(),
  avatarUrl: z.string().max(500).optional(),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: password,
});
