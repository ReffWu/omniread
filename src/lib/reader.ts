export type SourceKind =
  | "pdf"
  | "web"
  | "markdown"
  | "docx"
  | "text"
  | "code"
  | "json"
  | "html";

export type ReaderChunk = {
  id: string;
  title: string;
  content: string;
  summary: string;
  keywords: string[];
  section: string;
  index: number;
};

export type ReaderOutlineItem = {
  id: string;
  title: string;
  summary: string;
  chunkIds: string[];
};

export type ReaderDocument = {
  id: string;
  title: string;
  sourceKind: SourceKind;
  sourceLabel: string;
  createdAt: string;
  readingTime: number;
  textLength: number;
  overview: string;
  keyPoints: string[];
  questions: string[];
  outline: ReaderOutlineItem[];
  chunks: ReaderChunk[];
  rawText: string;
};

export type NoteCard = {
  id: string;
  title: string;
  content: string;
  sourceDocumentId?: string;
  sourceChunkIds?: string[];
  createdAt: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "that",
  "with",
  "from",
  "this",
  "have",
  "your",
  "into",
  "about",
  "after",
  "where",
  "which",
  "while",
  "what",
  "when",
  "will",
  "they",
  "them",
  "their",
  "there",
  "here",
  "also",
  "using",
  "used",
  "than",
  "因为",
  "可以",
  "一个",
  "以及",
  "如果",
  "需要",
  "我们",
  "你们",
  "他们",
  "这个",
  "那个",
  "进行",
  "其中",
  "通过",
  "相关",
]);

export function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function clampText(text: string, max = 240) {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (normalized.length <= max) {
    return normalized;
  }

  return `${normalized.slice(0, max).trim()}...`;
}

export function normalizeText(text: string) {
  return text
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\u0000/g, "")
    .trim();
}

function isHeading(line: string) {
  const trimmed = line.trim();

  if (!trimmed) {
    return false;
  }

  return (
    /^#{1,6}\s+/.test(trimmed) ||
    /^(\d+(\.\d+){0,3}|[A-Z])[\)\.]?\s+[A-Z0-9\u4e00-\u9fa5]/.test(trimmed) ||
    (/^[A-Z0-9 \-:]{4,80}$/.test(trimmed) && trimmed.split(" ").length <= 8) ||
    (/^[\u4e00-\u9fa5A-Za-z0-9][^。！？!?]{1,30}$/.test(trimmed) &&
      !/[，,；;]/.test(trimmed))
  );
}

function splitIntoSections(text: string) {
  const lines = normalizeText(text).split("\n");
  const sections: { title: string; body: string[] }[] = [];
  let current = { title: "开始阅读", body: [] as string[] };

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) {
      if (current.body.at(-1) !== "") {
        current.body.push("");
      }
      continue;
    }

    if (isHeading(trimmed) && current.body.length > 0) {
      sections.push(current);
      current = {
        title: trimmed.replace(/^#{1,6}\s+/, ""),
        body: [],
      };
      continue;
    }

    current.body.push(trimmed);
  }

  if (current.body.length > 0) {
    sections.push(current);
  }

  return sections.map((section, index) => ({
    title:
      section.title === "开始阅读" && index > 0 ? `章节 ${index + 1}` : section.title,
    text: normalizeText(section.body.join("\n")),
  }));
}

function keywordCandidates(text: string) {
  const tokens = text
    .toLowerCase()
    .replace(/[`~!@#$%^&*()_+=\-[\]{};:'",.<>/?\\|]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 4 && !STOP_WORDS.has(token));

  const counts = new Map<string, number>();

  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([token]) => token);
}

function firstSentence(text: string) {
  const sentence =
    text
      .split(/(?<=[。！？!?\.])\s+/)
      .map((item) => item.trim())
      .find(Boolean) ?? text.trim();

  return clampText(sentence, 140);
}

function chunkSection(title: string, text: string, startIndex: number) {
  const paragraphs = text.split(/\n{2,}/).map((item) => item.trim()).filter(Boolean);
  const chunks: ReaderChunk[] = [];
  let buffer = "";
  let index = startIndex;

  const pushChunk = () => {
    const content = normalizeText(buffer);
    if (!content) {
      return;
    }

    chunks.push({
      id: uid("chunk"),
      title,
      section: title,
      index,
      content,
      summary: firstSentence(content),
      keywords: keywordCandidates(content),
    });
    index += 1;
    buffer = "";
  };

  for (const paragraph of paragraphs) {
    const next = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
    if (next.length > 1100 && buffer) {
      pushChunk();
      buffer = paragraph;
      continue;
    }

    buffer = next;
  }

  pushChunk();

  return chunks;
}

function buildOutline(chunks: ReaderChunk[]) {
  const grouped = new Map<string, ReaderChunk[]>();

  for (const chunk of chunks) {
    const current = grouped.get(chunk.section) ?? [];
    current.push(chunk);
    grouped.set(chunk.section, current);
  }

  return [...grouped.entries()].map(([title, sectionChunks]) => ({
    id: uid("outline"),
    title,
    summary: firstSentence(sectionChunks.map((chunk) => chunk.summary).join(" ")),
    chunkIds: sectionChunks.map((chunk) => chunk.id),
  }));
}

function buildKeyPoints(outline: ReaderOutlineItem[], chunks: ReaderChunk[]) {
  const candidates = [
    ...outline.map((item) => item.summary),
    ...chunks.slice(0, 4).map((chunk) => chunk.summary),
  ]
    .map((item) => clampText(item, 140))
    .filter(Boolean);

  return [...new Set(candidates)].slice(0, 6);
}

function buildQuestions(outline: ReaderOutlineItem[]) {
  return outline.slice(0, 4).map((item) => `这部分最关键的判断是什么：${item.title}？`);
}

export function buildReaderDocument(input: {
  title: string;
  text: string;
  sourceKind: SourceKind;
  sourceLabel?: string;
}) {
  const normalized = normalizeText(input.text);
  const sections = splitIntoSections(normalized);
  let runningIndex = 0;
  const chunks = sections.flatMap((section) => {
    const sectionChunks = chunkSection(section.title, section.text, runningIndex);
    runningIndex += sectionChunks.length;
    return sectionChunks;
  });
  const outline = buildOutline(chunks);
  const keyPoints = buildKeyPoints(outline, chunks);
  const questions = buildQuestions(outline);
  const overview = keyPoints.slice(0, 3).join(" ");

  return {
    id: uid("doc"),
    title: input.title.trim() || "未命名内容",
    sourceKind: input.sourceKind,
    sourceLabel: input.sourceLabel ?? input.sourceKind.toUpperCase(),
    createdAt: new Date().toISOString(),
    readingTime: Math.max(1, Math.round(normalized.length / 450)),
    textLength: normalized.length,
    overview,
    keyPoints,
    questions,
    outline,
    chunks,
    rawText: normalized,
  } satisfies ReaderDocument;
}

export function makeNoteFromChunks(
  document: ReaderDocument,
  chunks: ReaderChunk[],
  customTitle?: string,
) {
  return {
    id: uid("note"),
    title: customTitle ?? `${document.title} · 阅读卡片`,
    content: chunks.map((chunk) => `- ${chunk.summary}`).join("\n"),
    sourceDocumentId: document.id,
    sourceChunkIds: chunks.map((chunk) => chunk.id),
    createdAt: new Date().toISOString(),
  } satisfies NoteCard;
}

export function localAnswer(params: {
  document?: ReaderDocument | null;
  selectedChunks: ReaderChunk[];
  question: string;
}) {
  const { document, selectedChunks, question } = params;
  const focusChunks =
    selectedChunks.length > 0
      ? selectedChunks
      : document?.chunks.slice(0, 3) ?? [];

  const focus = focusChunks
    .map(
      (chunk, index) =>
        `${index + 1}. [${chunk.section}] ${chunk.summary}\n${clampText(chunk.content, 220)}`,
    )
    .join("\n\n");

  const answerHeader = document
    ? `下面是基于《${document.title}》当前上下文的本地回答。`
    : "下面是基于当前上下文的本地回答。";

  return `${answerHeader}

你的问题：${question}

我先给出一个可继续追问的回答：
- 这份内容的核心脉络是：${document?.overview ?? "你还没有导入文档，但我们已经准备好开始。"}
- 当前最值得优先看的部分：${
    focusChunks[0]?.section ?? "先导入一份 PDF、网页或文档"
  }
- 如果你想更深入，建议继续问“这部分的证据链是什么”或“请按结构拆解”。

相关上下文：
${focus || "- 暂无选中片段"}
`;
}

export async function parsePdfFile(file: File) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({
    data: arrayBuffer,
    disableWorker: true,
  } as never).promise;

  const pages: string[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");
    pages.push(pageText);
  }

  return pages.join("\n\n");
}

export async function parseDocxFile(file: File) {
  const mammoth = await import("mammoth");
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value;
}

export function detectSourceKind(fileName: string): SourceKind {
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".md")) return "markdown";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  if (
    [
      ".ts",
      ".tsx",
      ".js",
      ".jsx",
      ".py",
      ".go",
      ".rs",
      ".java",
      ".cpp",
      ".c",
      ".swift",
      ".rb",
    ].some((suffix) => lower.endsWith(suffix))
  ) {
    return "code";
  }

  return "text";
}

export function fileTitle(fileName: string) {
  return fileName.replace(/\.[^.]+$/, "");
}
