import { actor, setup } from "rivetkit";
import { openai } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";

const OPENAI_MODEL = "gpt-4o-mini";

type Finding = {
  id: string;
  topic: string;
  kind: "paper" | "blog";
  title: string;
  url: string;
  summary: string;
  relevanceScore: number;
  aiSummary: string;
  whyItMatters: string;
  discoveredAt: number;
};

type ParallelSearchResult = {
  url: string;
  title: string | null;
  publish_date: string | null;
  excerpts: string[];
};

type ParallelSearchResponse = {
  results: ParallelSearchResult[];
};

async function searchTopic(
  topic: string,
  apiKey: string,
  signal: AbortSignal,
): Promise<ParallelSearchResult[]> {
  const response = await fetch("https://api.parallel.ai/v1/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      objective: `Find recent, high-quality research papers and technical blog posts about ${topic}. Prefer original papers, author blogs, and reputable engineering or research organizations.`,
      search_queries: [
        `${topic} recent research papers`,
        `${topic} technical research blog`,
      ],
      mode: "basic",
      max_chars_total: 12_000,
    }),
    signal,
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Parallel search failed (${response.status}): ${errorBody}`);
  }

  const data = (await response.json()) as ParallelSearchResponse;
  return data.results;
}

function classifyFinding(url: string): Finding["kind"] {
  const { hostname, pathname } = new URL(url);
  const paperHosts = ["arxiv.org", "doi.org", "openreview.net", "semanticscholar.org"];

  if (
    paperHosts.some((host) => hostname === host || hostname.endsWith(`.${host}`)) ||
    pathname.includes("/paper/") ||
    pathname.includes("/papers/")
  ) {
    return "paper";
  }

  return "blog";
}

const findingAnalysisSchema = z.object({
  analyses: z.array(
    z.object({
      id: z.string(),
      relevanceScore: z.number().min(0).max(100),
      summary: z.string(),
      whyItMatters: z.string(),
    }),
  ),
});

async function analyzeFindings(
  topics: string[],
  findings: Finding[],
  signal: AbortSignal,
): Promise<Finding[]> {
  const compactFindings = findings.map(({ id, topic, kind, title, url, summary }) => ({
    id,
    topic,
    kind,
    title,
    url,
    excerpt: summary.slice(0, 1_200),
  }));

  const { output } = await generateText({
    model: openai(OPENAI_MODEL),
    output: Output.object({ schema: findingAnalysisSchema }),
    system:
      "You are a research curator. Evaluate only the supplied sources. Do not invent claims. Return exactly one analysis for every supplied finding, preserving each id exactly.",
    prompt: `The user follows these topics:\n${JSON.stringify(topics)}\n\nAnalyze these search findings:\n${JSON.stringify(compactFindings)}`,
    abortSignal: signal,
  });

  const analysisById = new Map(output.analyses.map((analysis) => [analysis.id, analysis]));

  return findings
    .map((finding) => {
      const analysis = analysisById.get(finding.id);

      return {
        ...finding,
        relevanceScore: analysis?.relevanceScore ?? 0,
        aiSummary: analysis?.summary ?? finding.summary,
        whyItMatters: analysis?.whyItMatters ?? "The model did not analyze this result.",
      };
    })
    .sort((a, b) => b.relevanceScore - a.relevanceScore);
}

type AgentState = {
  userId: string;
  topics: string[];
  status: "idle" | "researching";
  findings: Finding[];
  researchRuns: number;
  lastResearchedAt: number | null;
  nextResearchAt: number | null;
};

type UserDirectoryState = {
  users: string[];
};

export const userDirectory = actor({
  state: { users: [] } as UserDirectoryState,
  actions: {
    listUsers: (c) => c.state.users,
    addUser: (c, name: string) => {
      const normalizedName = name.trim();

      if (!normalizedName) {
        throw new Error("User name is required");
      }

      if (!c.state.users.includes(normalizedName)) {
        c.state.users.push(normalizedName);
        c.state.users.sort((a, b) => a.localeCompare(b));
      }

      return normalizedName;
    },
  },
});

export const agent = actor({

  // bootstrap the state, using user id
  createState: (c): AgentState => {
    return {
      userId: c.key[0],
      topics: [],
      status: "idle",
      findings: [],
      researchRuns: 0,
      lastResearchedAt: null,
      nextResearchAt: null,
    };
  },

  // what can this actor do
  actions: {
    getProfile: (c) => c.state,
    getFindings: (c) => c.state.findings,
    addTopic: (c, topic: string) => {
      const normalizedTopic = topic.trim();

      if (normalizedTopic && !c.state.topics.includes(normalizedTopic)) {
        c.state.topics.push(normalizedTopic);
      }

      return c.state.topics;
    },
    removeTopic: (c, topic: string) => {
      c.state.topics = c.state.topics.filter(
        (existingTopic) => existingTopic !== topic,
      );

      return c.state.topics;
    },
    scheduleResearch: async (c, delaySeconds: number) => {
      if (!Number.isFinite(delaySeconds) || delaySeconds <= 0) {
        throw new Error("delaySeconds must be greater than zero");
      }

      if (c.state.topics.length === 0) {
        throw new Error("Add at least one topic before scheduling research");
      }

      const delayMilliseconds = Math.round(delaySeconds * 1_000);
      c.state.nextResearchAt = Date.now() + delayMilliseconds;
      await c.schedule.after(delayMilliseconds, "researchNow");

      return { nextResearchAt: c.state.nextResearchAt };
    },
    researchNow: async (c) => {
      const apiKey = process.env.PARALLEL_API_KEY;

      if (!apiKey) {
        throw new Error("PARALLEL_API_KEY is not set");
      }

      if (!process.env.OPENAI_API_KEY) {
        throw new Error("OPENAI_API_KEY is not set");
      }

      if (c.state.topics.length === 0) {
        throw new Error("Add at least one topic before researching");
      }

      c.state.status = "researching";
      c.state.nextResearchAt = null;

      try {
        const discoveredAt = Date.now();
        const searches = await Promise.all(
          c.state.topics.map(async (topic) => ({
            topic,
            results: await searchTopic(topic, apiKey, c.abortSignal),
          })),
        );

        const rawFindings = searches.flatMap(({ topic, results }) =>
          results.map((result): Finding => ({
            id: result.url,
            topic,
            kind: classifyFinding(result.url),
            title: result.title ?? result.url,
            url: result.url,
            summary: result.excerpts.join("\n\n"),
            relevanceScore: 0,
            aiSummary: "",
            whyItMatters: "",
            discoveredAt,
          })),
        );
        const findings = await analyzeFindings(
          c.state.topics,
          rawFindings,
          c.abortSignal,
        );

        c.state.findings = findings;
        c.state.researchRuns += 1;
        c.state.lastResearchedAt = discoveredAt;

        return findings;
      } finally {
        c.state.status = "idle";
      }
    },
  }
});

export const registry = setup({
	use: { agent, userDirectory },
});

registry.start();
