import "dotenv/config";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

type SeedProblem = {
  slug: string;
  title: string;
  difficulty: string;
  topics: string[];
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  examples: { input: string; output: string; explanation?: string }[];
  hints: string[];
  editorial: string;
  points: number;
  isDaily?: boolean;
  cases: { input: string; output: string; hidden: boolean }[];
};

const catalogPath = path.join(process.cwd(), "prisma", "dsa-problems.json");
const problems: SeedProblem[] = (JSON.parse(readFileSync(catalogPath, "utf8")) as SeedProblem[]).map((problem) => ({
  ...problem,
  difficulty: problem.difficulty.toUpperCase(),
}));

function problemData(problem: SeedProblem) {
  return {
    title: problem.title,
    difficulty: problem.difficulty,
    statement: problem.statement,
    inputFormat: problem.inputFormat,
    outputFormat: problem.outputFormat,
    constraints: problem.constraints,
    examples: JSON.stringify(problem.examples),
    hints: JSON.stringify(problem.hints),
    editorial: problem.editorial,
    topics: JSON.stringify(problem.topics),
    points: problem.points,
    isDaily: Boolean(problem.isDaily),
  };
}

type SeedLesson = { order: number; title: string; content: string; resourceUrl?: string; type?: string; exercises?: string[]; miniProject?: string };
type SeedRoadmap = { slug: string; title: string; description: string; pathType: string; color: string; lessons: SeedLesson[] };

const doc = (label: string, url: string) => `${label}: ${url}`;

const roadmaps: SeedRoadmap[] = [
  {
    slug: "python-development", title: "Python Development", pathType: "LANGUAGE", color: "#f5c542",
    description: "From syntax basics to packaging a real command-line application.",
    lessons: [
      { order: 1, title: "Syntax and data types", content: "Variables, numbers, strings, lists, dicts and basic operators.", resourceUrl: doc("Python tutorial", "https://docs.python.org/3/tutorial/introduction.html"), exercises: ["count-vowels"] },
      { order: 2, title: "Control flow", content: "Conditionals, loops and comprehension syntax.", resourceUrl: doc("Control flow", "https://docs.python.org/3/tutorial/controlflow.html"), exercises: ["is-palindrome", "count-vowels"] },
      { order: 3, title: "Functions and modules", content: "Arguments, return values, scope and the standard library.", resourceUrl: doc("Modules", "https://docs.python.org/3/tutorial/modules.html"), exercises: ["nth-fibonacci"] },
      { order: 4, title: "Files and errors", content: "Reading files, exceptions and context managers.", resourceUrl: doc("Reading and writing files", "https://docs.python.org/3/tutorial/inputoutput.html"), miniProject: "Build a note-taking CLI that saves entries to a JSON file." },
      { order: 5, title: "Packages and tests", content: "Virtual environments, pip and the unittest module.", resourceUrl: doc("unittest", "https://docs.python.org/3/library/unittest.html"), miniProject: "Package your CLI and publish it locally with a test suite." },
    ],
  },
  {
    slug: "javascript-fundamentals", title: "JavaScript Fundamentals", pathType: "LANGUAGE", color: "#f7df1e",
    description: "Master modern JavaScript before moving to frameworks.",
    lessons: [
      { order: 1, title: "Values, variables and types", content: "let/const, primitives, coercion and equality.", resourceUrl: doc("MDN JavaScript guide", "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide") },
      { order: 2, title: "Functions and arrays", content: "Closures, callbacks and common array methods.", exercises: ["longest-word", "second-largest"] },
      { order: 3, title: "Objects and prototypes", content: "Object literals, classes and property descriptors." },
      { order: 4, title: "Asynchronous JavaScript", content: "Promises, async/await and event loop basics.", resourceUrl: doc("Using promises", "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises") },
      { order: 5, title: "Modules and tooling", content: "ES modules, npm and bundlers.", miniProject: "Ship a small browser utility as an npm-style module." },
    ],
  },
  {
    slug: "web-development", title: "Web Development", pathType: "TRACK", color: "#61dafb",
    description: "HTML, CSS and JavaScript through to a deployed responsive site.",
    lessons: [
      { order: 1, title: "Semantic HTML", content: "Document structure, forms and accessibility.", resourceUrl: doc("MDN HTML", "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content") },
      { order: 2, title: "Modern CSS", content: "Flexbox, grid, custom properties and responsive design.", resourceUrl: doc("MDN CSS", "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics") },
      { order: 3, title: "DOM scripting", content: "Selectors, events and dynamic updates." },
      { order: 4, title: "Fetch and APIs", content: "HTTP basics, JSON and error handling.", miniProject: "Build a weather dashboard using a public API." },
      { order: 5, title: "Ship it", content: "Performance, metadata and deployment.", miniProject: "Deploy your project and document it in a README." },
    ],
  },
  {
    slug: "dsa-foundations", title: "Data Structures & Algorithms", pathType: "TRACK", color: "#a78bfa",
    description: "A structured path through the topics most often tested in interviews.",
    lessons: [
      { order: 1, title: "Complexity analysis", content: "Big-O notation, time/space tradeoffs and amortized cost.", exercises: ["sum-of-two-numbers"] },
      { order: 2, title: "Arrays and strings", content: "Two pointers, sliding window and in-place edits.", exercises: ["reverse-a-string", "count-vowels", "second-largest"] },
      { order: 3, title: "Hashing", content: "Hash maps, sets and collision basics.", exercises: ["missing-number", "count-vowels"] },
      { order: 4, title: "Stacks and queues", content: "LIFO/FIFO, monotonic structures and typical use cases.", exercises: ["balanced-parentheses"] },
      { order: 5, title: "Searching and sorting", content: "Binary search, merge sort and quick sort.", exercises: ["count-occurrences"] },
      { order: 6, title: "Recursion and dynamic programming", content: "Memoization, tabulation and overlapping subproblems.", exercises: ["nth-fibonacci", "maximum-subarray-sum"] },
      { order: 7, title: "Graphs", content: "Representation, BFS, DFS and shortest paths.", miniProject: "Implement dependency resolution for a small package graph." },
    ],
  },
  {
    slug: "c-programming", title: "C Programming", pathType: "LANGUAGE", color: "#6aa9ff",
    description: "Systems-level fundamentals: memory, pointers and the standard library.",
    lessons: [
      { order: 1, title: "Types and control flow", content: "Variables, operators, loops and functions." },
      { order: 2, title: "Arrays and strings", content: "Character arrays and null termination.", exercises: ["reverse-a-string"] },
      { order: 3, title: "Pointers", content: "Address-of, dereference and pointer arithmetic." },
      { order: 4, title: "Memory management", content: "malloc, free and common memory bugs.", miniProject: "Write a dynamic string library." },
      { order: 5, title: "Files and structs", content: "File I/O and composite data types.", miniProject: "Build a CSV record tool." },
    ],
  },
  {
    slug: "java-programming", title: "Java Programming", pathType: "LANGUAGE", color: "#f89820",
    description: "Object-oriented Java with collections, streams and testing.",
    lessons: [
      { order: 1, title: "Language basics", content: "Types, classes, methods and the JVM.", resourceUrl: doc("Oracle Java tutorials", "https://docs.oracle.com/javase/tutorial/java/index.html") },
      { order: 2, title: "Objects and inheritance", content: "Interfaces, abstract classes and polymorphism." },
      { order: 3, title: "Collections and generics", content: "List, Set, Map and the Collections API.", exercises: ["second-largest", "missing-number"] },
      { order: 4, title: "Exceptions and streams", content: "Error handling and the Stream API." },
      { order: 5, title: "Build and test", content: "Maven/Gradle basics and JUnit.", miniProject: "Create a tested library and publish the jar locally." },
    ],
  },
  {
    slug: "full-stack-development", title: "Full-Stack Development", pathType: "TRACK", color: "#5b7cfa",
    description: "Design an API, build a client, add authentication and deploy both.",
    lessons: [
      { order: 1, title: "HTTP and REST", content: "Methods, status codes, resources and pagination.", resourceUrl: doc("MDN HTTP", "https://developer.mozilla.org/en-US/docs/Web/HTTP") },
      { order: 2, title: "Relational data", content: "Tables, keys, indexes and joins." },
      { order: 3, title: "Authentication", content: "Password hashing, sessions and authorization.", miniProject: "Add sign-up and sign-in to a small app." },
      { order: 4, title: "Client state", content: "Server state vs client state and caching." },
      { order: 5, title: "Deployment", content: "Environment configuration, logs and migrations.", miniProject: "Deploy a full-stack app with a managed database." },
    ],
  },
  {
    slug: "open-source-contribution", title: "Open Source Contribution", pathType: "CAREER", color: "#34d399",
    description: "Find an issue, set up a project, submit a patch and take part in review.",
    lessons: [
      { order: 1, title: "Git essentials", content: "Clone, branch, commit, diff and pull requests.", resourceUrl: doc("Git documentation", "https://git-scm.com/doc") },
      { order: 2, title: "Finding a first issue", content: "Labels, good-first-issue conventions and scope." },
      { order: 3, title: "Reading a codebase", content: "Entry points, tests and contributor guides." },
      { order: 4, title: "Writing the patch", content: "Small commits, tests and clear pull request descriptions.", miniProject: "Land a documentation or test improvement in a public repository." },
      { order: 5, title: "Code review", content: "Responding to feedback and maintaining your contribution." },
    ],
  },
  {
    slug: "backend-development", title: "Backend Development", pathType: "TRACK", color: "#38bdf8",
    description: "Build reliable services with APIs, databases, caching and queues.",
    lessons: [
      { order: 1, title: "Server fundamentals", content: "Processes, ports and request lifecycle." },
      { order: 2, title: "API design", content: "Versioning, validation and consistent errors." },
      { order: 3, title: "Databases", content: "Schema design, indexes and transactions." },
      { order: 4, title: "Background jobs", content: "Queues, retries and idempotency.", miniProject: "Add an email job with retry handling." },
      { order: 5, title: "Observability", content: "Structured logs, metrics and health checks.", miniProject: "Instrument a service with request metrics." },
    ],
  },
];

async function main() {
  const slugs = problems.map((problem) => problem.slug);
  const existing = await prisma.codingProblem.findMany({
    where: { slug: { in: slugs } },
    select: { id: true, slug: true },
  });
  const existingSlugs = new Set(existing.map((record) => record.slug));
  const newProblems = problems.filter((problem) => !existingSlugs.has(problem.slug));

  for (let index = 0; index < newProblems.length; index += 100) {
    await prisma.codingProblem.createMany({
      data: newProblems.slice(index, index + 100).map((problem) => ({ slug: problem.slug, ...problemData(problem) })),
    });
  }
  for (const problem of problems) {
    if (existingSlugs.has(problem.slug)) {
      await prisma.codingProblem.update({ where: { slug: problem.slug }, data: problemData(problem) });
    }
  }

  const records = await prisma.codingProblem.findMany({
    where: { slug: { in: slugs } },
    select: { id: true, slug: true },
  });
  const idBySlug = new Map(records.map((record) => [record.slug, record.id]));
  await prisma.testCase.deleteMany({ where: { problem: { slug: { in: slugs } } } });

  const caseData = problems.flatMap((problem) => {
    const problemId = idBySlug.get(problem.slug);
    if (!problemId) return [];
    return problem.cases.map((testCase, index) => ({
      problemId,
      input: testCase.input,
      expectedOutput: testCase.output,
      isHidden: testCase.hidden,
      order: index,
    }));
  });
  for (let index = 0; index < caseData.length; index += 400) {
    await prisma.testCase.createMany({ data: caseData.slice(index, index + 400) });
  }

  for (const roadmap of roadmaps) {
    const record = await prisma.roadmap.upsert({
      where: { slug: roadmap.slug },
      update: { title: roadmap.title, description: roadmap.description, pathType: roadmap.pathType, color: roadmap.color },
      create: { slug: roadmap.slug, title: roadmap.title, description: roadmap.description, pathType: roadmap.pathType, color: roadmap.color },
    });
    await prisma.lesson.deleteMany({ where: { roadmapId: record.id } });
    await prisma.lesson.createMany({
      data: roadmap.lessons.map((lesson) => ({
        roadmapId: record.id,
        order: lesson.order,
        title: lesson.title,
        content: lesson.content,
        resourceUrl: lesson.resourceUrl ?? null,
        type: lesson.type ?? "lesson",
        exercises: JSON.stringify(lesson.exercises ?? []),
        miniProject: lesson.miniProject ?? null,
      })),
    });
  }

  await prisma.event.deleteMany({});
  await prisma.event.createMany({
    data: [
      { title: "Weekly Problem Sprint", description: "Solve five curated problems with the community.", startsAt: new Date(Date.now() + 3 * 86400000), url: "/practice", community: "DevSphere" },
      { title: "Open Source Onboarding", description: "Pair on a first contribution.", startsAt: new Date(Date.now() + 7 * 86400000), url: "/roadmap/open-source-contribution", community: "DevSphere" },
    ],
  });

  const recruiterPassword = await bcrypt.hash("SamplePass123!", 12);
  const recruiter = await prisma.user.upsert({
    where: { email: "recruiter@devsphere.local" },
    update: {},
    create: {
      name: "DevSphere Recruiter",
      email: "recruiter@devsphere.local",
      passwordHash: recruiterPassword,
      role: "RECRUITER",
      emailVerified: true,
      onboarded: true,
      skillLevel: "ADVANCED",
    },
  });
  const company = await prisma.company.upsert({
    where: { id: "seed-company-devsphere-labs" },
    update: {},
    create: {
      id: "seed-company-devsphere-labs",
      ownerId: recruiter.id,
      name: "DevSphere Labs",
      description: "A remote-first engineering team hiring developers who love to build and learn.",
      website: "https://devsphere.local",
      verified: true,
    },
  });
  const sampleJobs = [
    { id: "seed-job-frontend-intern", title: "Frontend Engineer Intern", type: "INTERNSHIP", location: "Remote", experience: "Student / Early career", salary: "Stipend", skills: JSON.stringify(["JavaScript", "React", "CSS"]), description: "Build polished product interfaces with the DevSphere frontend team. You will work on accessible components, responsive layouts and real user feedback." },
    { id: "seed-job-fullstack-junior", title: "Junior Full Stack Developer", type: "FULL_TIME", location: "Remote", experience: "0-2 years", salary: "Competitive", skills: JSON.stringify(["JavaScript", "Python", "SQL", "React"]), description: "Ship end-to-end features across our API and web app, write tests and grow with senior engineers through code reviews and pairing." },
    { id: "seed-job-dsa-mentor", title: "DSA Mentor (Part Time)", type: "PART_TIME", location: "Remote", experience: "Intermediate", salary: "Per session", skills: JSON.stringify(["Algorithms", "Problem Solving", "Python", "Teaching"]), description: "Guide students through algorithm fundamentals, review solutions and help them build confidence with problem-solving patterns." },
  ];
  for (const job of sampleJobs) {
    if ((await prisma.job.count({ where: { id: job.id } })) === 0) {
      await prisma.job.create({
        data: {
          ...job,
          recruiterId: recruiter.id,
          companyId: company.id,
          status: "OPEN",
          verified: true,
          createdAt: new Date(),
        },
      });
    }
  }

  if (process.env.SEED_DEMO_DATA === "true") {
    const passwordHash = await bcrypt.hash("SamplePass123!", 12);
    const demo = await prisma.user.upsert({
      where: { email: "demo@devsphere.local" },
      update: {},
      create: {
        name: "Sample Developer",
        email: "demo@devsphere.local",
        passwordHash,
        role: "DEVELOPER",
        emailVerified: true,
        onboarded: true,
        skillLevel: "INTERMEDIATE",
        preferredLanguage: "javascript",
        careerGoal: "PLACEMENT",
      },
    });
    await prisma.profile.upsert({
      where: { userId: demo.id },
      update: {},
      create: {
        userId: demo.id,
        headline: "Sample profile — replace with your own details",
        about: "This account and all of its content are sample data created by the seed script.",
        skills: JSON.stringify(["JavaScript", "Python", "SQL"]),
        languages: JSON.stringify(["JavaScript", "Python"]),
        isPublic: true,
      },
    });
    const existingPosts = await prisma.post.count({ where: { authorId: demo.id } });
    if (existingPosts === 0) {
      await prisma.post.create({
        data: {
          authorId: demo.id,
          type: "POST",
          body: "[Sample post] This is seeded demonstration content, not real user activity.",
        },
      });
    }
  }

  console.log(`Seeded ${problems.length} problems, ${roadmaps.length} roadmaps.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
