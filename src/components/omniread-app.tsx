"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bot,
  BrainCircuit,
  FileCode2,
  FileText,
  Globe,
  Highlighter,
  Import,
  Layers3,
  Library,
  Link2,
  LoaderCircle,
  MessageSquareText,
  NotebookPen,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import clsx from "clsx";
import {
  buildReaderDocument,
  ChatMessage,
  detectSourceKind,
  fileTitle,
  localAnswer,
  makeNoteFromChunks,
  NoteCard,
  parseDocxFile,
  parsePdfFile,
  ReaderDocument,
  ReaderChunk,
  uid,
} from "@/lib/reader";

type AIConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
};

const QUICK_PROMPTS = [
  "帮我用 5 条讲清这份内容的主线",
  "找出其中最值得深入阅读的 3 个部分",
  "把当前选中内容改写成可落地的行动项",
  "请用新手也能理解的方式解释",
];

const DEFAULT_AI_CONFIG: AIConfig = {
  baseUrl: "",
  apiKey: "",
  model: "gpt-4o-mini",
  systemPrompt:
    "你是 OmniRead 的阅读搭档。请严格围绕给定内容回答，优先输出结构化结论、证据点和下一步建议。",
};

function StatCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-3xl border border-white/8 bg-white/6 p-4 shadow-[0_20px_80px_rgba(5,12,24,0.18)]">
      <p className="text-xs uppercase tracking-[0.28em] text-sky-100/55">{label}</p>
      <p className="mt-3 text-2xl font-semibold text-white">{value}</p>
      <p className="mt-2 text-sm text-slate-300">{detail}</p>
    </div>
  );
}

function Pill({
  active,
  children,
  onClick,
}: {
  active?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "rounded-full border px-3 py-1.5 text-sm transition",
        active
          ? "border-emerald-300/55 bg-emerald-400/18 text-emerald-50"
          : "border-white/10 bg-white/5 text-slate-300 hover:border-sky-300/35 hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function buildContext(document: ReaderDocument | null, chunks: ReaderChunk[]) {
  if (!document) {
    return "";
  }

  const focusChunks = chunks.length > 0 ? chunks : document.chunks.slice(0, 4);

  return [
    `标题：${document.title}`,
    `概览：${document.overview}`,
    "关键点：",
    ...document.keyPoints.map((item, index) => `${index + 1}. ${item}`),
    "",
    "焦点片段：",
    ...focusChunks.map(
      (chunk, index) =>
        `${index + 1}. [${chunk.section}] ${chunk.summary}\n${chunk.content.slice(0, 900)}`,
    ),
  ].join("\n");
}

export default function OmniReadApp() {
  const [hasHydrated, setHasHydrated] = useState(false);
  const [documents, setDocuments] = useState<ReaderDocument[]>([]);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [selectedChunkIds, setSelectedChunkIds] = useState<string[]>([]);
  const [notes, setNotes] = useState<NoteCard[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [textTitle, setTextTitle] = useState("");
  const [textInput, setTextInput] = useState("");
  const [aiConfig, setAiConfig] = useState<AIConfig>(DEFAULT_AI_CONFIG);
  const [status, setStatus] = useState("准备好了。先导入一份内容，我们就开始阅读。");
  const [isImporting, setIsImporting] = useState(false);
  const [isChatting, setIsChatting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("omniread-workspace");
    if (!saved) {
      setHasHydrated(true);
      return;
    }

    try {
      const parsed = JSON.parse(saved) as {
        documents: ReaderDocument[];
        activeDocumentId: string | null;
        selectedChunkIds: string[];
        notes: NoteCard[];
        messages: ChatMessage[];
        aiConfig: AIConfig;
      };
      setDocuments(parsed.documents ?? []);
      setActiveDocumentId(parsed.activeDocumentId ?? null);
      setSelectedChunkIds(parsed.selectedChunkIds ?? []);
      setNotes(parsed.notes ?? []);
      setMessages(parsed.messages ?? []);
      setAiConfig(parsed.aiConfig ?? DEFAULT_AI_CONFIG);
      setStatus("已从本地恢复工作区。");
    } catch {
      setStatus("本地工作区恢复失败，已跳过。");
    } finally {
      setHasHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hasHydrated) {
      return;
    }

    window.localStorage.setItem(
      "omniread-workspace",
      JSON.stringify({
        documents,
        activeDocumentId,
        selectedChunkIds,
        notes,
        messages,
        aiConfig,
      }),
    );
  }, [
    documents,
    activeDocumentId,
    selectedChunkIds,
    notes,
    messages,
    aiConfig,
    hasHydrated,
  ]);

  const activeDocument = useMemo(
    () => documents.find((item) => item.id === activeDocumentId) ?? null,
    [documents, activeDocumentId],
  );

  const selectedChunks = useMemo(() => {
    if (!activeDocument) {
      return [];
    }

    return activeDocument.chunks.filter((chunk) => selectedChunkIds.includes(chunk.id));
  }, [activeDocument, selectedChunkIds]);

  const addDocument = (document: ReaderDocument) => {
    setDocuments((current) => [document, ...current]);
    setActiveDocumentId(document.id);
    setSelectedChunkIds([]);
    setStatus(`已导入《${document.title}》，可以开始问问题或做笔记了。`);
  };

  const resetWorkspace = () => {
    setDocuments([]);
    setActiveDocumentId(null);
    setSelectedChunkIds([]);
    setNotes([]);
    setMessages([]);
    setStatus("工作区已清空。");
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) {
      return;
    }

    setIsImporting(true);

    try {
      for (const file of Array.from(fileList)) {
        const sourceKind = detectSourceKind(file.name);
        let text = "";

        if (sourceKind === "pdf") {
          setStatus(`正在解析 PDF：${file.name}`);
          text = await parsePdfFile(file);
        } else if (sourceKind === "docx") {
          setStatus(`正在提取 DOCX：${file.name}`);
          text = await parseDocxFile(file);
        } else if (sourceKind === "html") {
          const rawHtml = await file.text();
          const doc = new DOMParser().parseFromString(rawHtml, "text/html");
          text = doc.body?.innerText ?? rawHtml;
        } else {
          text = await file.text();
        }

        const document = buildReaderDocument({
          title: fileTitle(file.name),
          text,
          sourceKind,
          sourceLabel: file.name,
        });
        addDocument(document);
      }
    } catch (error) {
      setStatus(
        error instanceof Error ? `导入失败：${error.message}` : "导入失败，请重试。",
      );
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleImportUrl = async () => {
    if (!urlInput.trim()) {
      setStatus("先输入一个网页链接。");
      return;
    }

    setIsImporting(true);
    setStatus(`正在提取网页正文：${urlInput}`);

    try {
      const response = await fetch("/api/extract-url", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data = (await response.json()) as {
        title?: string;
        text?: string;
        error?: string;
      };

      if (!response.ok || !data.text) {
        throw new Error(data.error || "网页提取失败");
      }

      addDocument(
        buildReaderDocument({
          title: data.title || urlInput.trim(),
          text: data.text,
          sourceKind: "web",
          sourceLabel: urlInput.trim(),
        }),
      );
      setUrlInput("");
    } catch (error) {
      setStatus(
        error instanceof Error ? `网页导入失败：${error.message}` : "网页导入失败。",
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportText = () => {
    if (!textInput.trim()) {
      setStatus("先贴入一段正文。");
      return;
    }

    const document = buildReaderDocument({
      title: textTitle.trim() || "临时阅读草稿",
      text: textInput,
      sourceKind: "text",
      sourceLabel: "粘贴内容",
    });
    addDocument(document);
    setTextTitle("");
    setTextInput("");
  };

  const toggleChunk = (chunkId: string) => {
    setSelectedChunkIds((current) =>
      current.includes(chunkId)
        ? current.filter((item) => item !== chunkId)
        : [...current, chunkId],
    );
  };

  const createNoteFromSelection = () => {
    if (!activeDocument || selectedChunks.length === 0) {
      setStatus("先选中一个或多个片段，再写入笔记画布。");
      return;
    }

    const note = makeNoteFromChunks(activeDocument, selectedChunks);
    setNotes((current) => [note, ...current]);
    setStatus(`已把 ${selectedChunks.length} 个片段写入笔记画布。`);
  };

  const sendPrompt = async (overridePrompt?: string) => {
    const content = (overridePrompt ?? prompt).trim();
    if (!content) {
      setStatus("先输入你想问的问题。");
      return;
    }

    const userMessage: ChatMessage = {
      id: uid("message"),
      role: "user",
      content,
      createdAt: new Date().toISOString(),
    };

    setMessages((current) => [...current, userMessage]);
    setPrompt("");
    setIsChatting(true);

    const context = buildContext(activeDocument, selectedChunks);

    try {
      let answer = "";
      if (aiConfig.baseUrl && aiConfig.apiKey && aiConfig.model) {
        setStatus("正在向你配置的模型请求回答...");
        const response = await fetch("/api/ai", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...aiConfig,
            context,
            messages: [...messages, userMessage].map((item) => ({
              role: item.role,
              content: item.content,
            })),
          }),
        });
        const data = (await response.json()) as { content?: string; error?: string };

        if (!response.ok || !data.content) {
          throw new Error(data.error || "模型没有返回内容");
        }

        answer = data.content;
      } else {
        setStatus("未配置模型，已切换到本地启发式阅读助手。");
        answer = localAnswer({
          document: activeDocument,
          selectedChunks,
          question: content,
        });
      }

      setMessages((current) => [
        ...current,
        {
          id: uid("message"),
          role: "assistant",
          content: answer,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          id: uid("message"),
          role: "assistant",
          content:
            error instanceof Error
              ? `这次请求失败了：${error.message}`
              : "这次请求失败了，请稍后再试。",
          createdAt: new Date().toISOString(),
        },
      ]);
      setStatus("AI 请求失败，已把错误写到对话区。");
    } finally {
      setIsChatting(false);
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(37,99,235,0.14),_transparent_28%),radial-gradient(circle_at_80%_20%,_rgba(16,185,129,0.14),_transparent_24%),linear-gradient(180deg,_#07111f_0%,_#08111c_32%,_#050a12_100%)] text-white">
      <div className="absolute inset-0 bg-[linear-gradient(rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.08)_1px,transparent_1px)] bg-[size:54px_54px] opacity-[0.08]" />
      <div className="relative mx-auto flex min-h-screen max-w-[1680px] flex-col px-4 py-4 md:px-6">
        <header className="mb-4 rounded-[32px] border border-white/10 bg-white/6 px-5 py-5 shadow-[0_40px_120px_rgba(0,0,0,0.24)] backdrop-blur-xl">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-4xl">
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.3em] text-sky-100/60">
                <span className="rounded-full border border-sky-300/20 bg-sky-300/10 px-3 py-1">
                  纯开源
                </span>
                <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1">
                  全内容阅读
                </span>
                <span className="rounded-full border border-fuchsia-300/20 bg-fuchsia-300/10 px-3 py-1">
                  Local-first 工作台
                </span>
              </div>
              <h1 className="max-w-5xl text-4xl font-semibold tracking-tight text-white md:text-6xl">
                OmniRead
                <span className="block bg-gradient-to-r from-sky-200 via-emerald-200 to-fuchsia-200 bg-clip-text text-transparent">
                  让 PDF、网页、Markdown、代码、DOCX 在同一个阅读空间里被真正理解
                </span>
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-slate-300 md:text-lg">
                我们做的不是“再来一个 AI 总结按钮”，而是一个纯开源、可自托管、支持任意内容类型的阅读工作台：
                导入、结构化、聚焦、对话、沉淀，都在一个地方完成。
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 xl:w-[540px]">
              <StatCard
                label="内容范围"
                value="All"
                detail="PDF、网页、Markdown、TXT、代码、DOCX 一次打通"
              />
              <StatCard
                label="阅读范式"
                value="Non-linear"
                detail="关键点导航、上下文问答、阅读画布一体化"
              />
              <StatCard
                label="模型策略"
                value="Open"
                detail="默认本地启发式可用，也支持 OpenAI 兼容接口"
              />
            </div>
          </div>
        </header>

        <div className="grid flex-1 gap-4 xl:grid-cols-[330px_minmax(0,1fr)_400px]">
          <aside className="space-y-4 rounded-[30px] border border-white/10 bg-slate-950/55 p-4 shadow-[0_30px_90px_rgba(2,8,23,0.35)] backdrop-blur-xl">
            <section className="rounded-[28px] border border-white/8 bg-white/5 p-4">
              <div className="mb-4 flex items-center gap-3">
                <div className="rounded-2xl border border-sky-300/20 bg-sky-300/12 p-2 text-sky-100">
                  <Import className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">导入内容</h2>
                  <p className="text-sm text-slate-300">把任何你要读的东西拉进来。</p>
                </div>
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 text-left transition hover:border-sky-300/40 hover:bg-slate-900"
                >
                  <div>
                    <p className="font-medium">上传文件</p>
                    <p className="text-sm text-slate-400">PDF / Markdown / TXT / DOCX / 代码</p>
                  </div>
                  {isImporting ? (
                    <LoaderCircle className="h-5 w-5 animate-spin text-sky-200" />
                  ) : (
                    <Upload className="h-5 w-5 text-sky-200" />
                  )}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={(event) => void handleFiles(event.target.files)}
                />

                <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-3">
                  <label className="mb-2 block text-sm font-medium text-slate-200">
                    网页导入
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={urlInput}
                      onChange={(event) => setUrlInput(event.target.value)}
                      placeholder="https://example.com/article"
                      className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none ring-0 transition placeholder:text-slate-500 focus:border-sky-300/40"
                    />
                    <button
                      type="button"
                      onClick={() => void handleImportUrl()}
                      className="rounded-2xl border border-sky-300/25 bg-sky-400/15 px-3 py-2 text-sm font-medium text-sky-50 transition hover:bg-sky-400/25"
                    >
                      <Globe className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-3">
                  <label className="mb-2 block text-sm font-medium text-slate-200">
                    粘贴内容
                  </label>
                  <input
                    value={textTitle}
                    onChange={(event) => setTextTitle(event.target.value)}
                    placeholder="给这份内容起个名字"
                    className="mb-2 w-full rounded-2xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-emerald-300/40"
                  />
                  <textarea
                    value={textInput}
                    onChange={(event) => setTextInput(event.target.value)}
                    placeholder="把文章、会议纪要、播客 transcript、研究草稿、接口文档或代码说明直接贴进来。"
                    rows={6}
                    className="w-full rounded-2xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-emerald-300/40"
                  />
                  <button
                    type="button"
                    onClick={handleImportText}
                    className="mt-3 inline-flex items-center gap-2 rounded-2xl border border-emerald-300/25 bg-emerald-400/15 px-4 py-2 text-sm font-medium text-emerald-50 transition hover:bg-emerald-400/25"
                  >
                    <ArrowRight className="h-4 w-4" />
                    生成阅读稿
                  </button>
                </div>
              </div>
            </section>

            <section className="rounded-[28px] border border-white/8 bg-white/5 p-4">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="rounded-2xl border border-fuchsia-300/20 bg-fuchsia-300/12 p-2 text-fuchsia-100">
                    <Library className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold">阅读库</h2>
                    <p className="text-sm text-slate-300">本地保存，刷新后自动恢复。</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetWorkspace}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300 transition hover:border-rose-300/30 hover:text-white"
                >
                  清空
                </button>
              </div>

              <div className="space-y-2">
                {documents.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 px-4 py-5 text-sm text-slate-400">
                    还没有导入内容。先上传一个 PDF 或贴入一段文本，我们就能开始。
                  </div>
                ) : (
                  documents.map((document) => (
                    <button
                      type="button"
                      key={document.id}
                      onClick={() => {
                        setActiveDocumentId(document.id);
                        setSelectedChunkIds([]);
                      }}
                      className={clsx(
                        "w-full rounded-2xl border p-3 text-left transition",
                        activeDocumentId === document.id
                          ? "border-sky-300/35 bg-sky-400/12"
                          : "border-white/10 bg-slate-900/60 hover:border-white/20 hover:bg-slate-900/85",
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-white">{document.title}</p>
                          <p className="mt-1 text-xs uppercase tracking-[0.22em] text-slate-400">
                            {document.sourceKind} · {document.readingTime} 分钟阅读量
                          </p>
                        </div>
                        <span className="rounded-full border border-white/10 px-2 py-1 text-xs text-slate-300">
                          {document.chunks.length} 段
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-slate-300">{document.overview}</p>
                    </button>
                  ))
                )}
              </div>
            </section>
          </aside>

          <section className="rounded-[30px] border border-white/10 bg-slate-950/55 p-4 shadow-[0_30px_90px_rgba(2,8,23,0.35)] backdrop-blur-xl">
            {activeDocument ? (
              <div className="grid gap-4">
                <div className="rounded-[28px] border border-white/8 bg-[linear-gradient(135deg,rgba(56,189,248,0.15),rgba(14,116,144,0.04),rgba(244,114,182,0.08))] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="max-w-4xl">
                      <p className="text-xs uppercase tracking-[0.32em] text-sky-100/60">
                        正在阅读
                      </p>
                      <h2 className="mt-3 text-3xl font-semibold tracking-tight">
                        {activeDocument.title}
                      </h2>
                      <p className="mt-4 max-w-3xl text-base leading-7 text-slate-200">
                        {activeDocument.overview}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Pill>{activeDocument.sourceKind.toUpperCase()}</Pill>
                      <Pill>{activeDocument.chunks.length} 个阅读片段</Pill>
                      <Pill>{activeDocument.readingTime} 分钟阅读量</Pill>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={createNoteFromSelection}
                      className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-400/15 px-4 py-2 text-sm font-medium text-emerald-50 transition hover:bg-emerald-400/25"
                    >
                      <NotebookPen className="h-4 w-4" />
                      选中片段写入画布
                    </button>
                    <button
                      type="button"
                      onClick={() => void sendPrompt("帮我把这份内容拆成一个适合分享的结构大纲")}
                      className="inline-flex items-center gap-2 rounded-full border border-sky-300/25 bg-sky-400/15 px-4 py-2 text-sm font-medium text-sky-50 transition hover:bg-sky-400/25"
                    >
                      <BrainCircuit className="h-4 w-4" />
                      生成结构大纲
                    </button>
                    <button
                      type="button"
                      onClick={() => void sendPrompt("告诉我应该先读哪三段，为什么")}
                      className="inline-flex items-center gap-2 rounded-full border border-fuchsia-300/25 bg-fuchsia-400/15 px-4 py-2 text-sm font-medium text-fuchsia-50 transition hover:bg-fuchsia-400/25"
                    >
                      <Highlighter className="h-4 w-4" />
                      找阅读优先级
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                  <div className="rounded-[28px] border border-white/8 bg-white/5 p-4">
                    <div className="mb-4 flex items-center gap-3">
                      <div className="rounded-2xl border border-emerald-300/20 bg-emerald-300/12 p-2 text-emerald-100">
                        <Sparkles className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold">关键点导航</h3>
                        <p className="text-sm text-slate-300">先决定看哪里，再决定怎么深挖。</p>
                      </div>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      {activeDocument.keyPoints.map((point) => (
                        <div
                          key={point}
                          className="rounded-2xl border border-white/8 bg-slate-900/70 p-4 text-sm leading-6 text-slate-200"
                        >
                          {point}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-[28px] border border-white/8 bg-white/5 p-4">
                    <div className="mb-4 flex items-center gap-3">
                      <div className="rounded-2xl border border-sky-300/20 bg-sky-300/12 p-2 text-sky-100">
                        <Layers3 className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold">推荐追问</h3>
                        <p className="text-sm text-slate-300">把阅读切进问题驱动模式。</p>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {activeDocument.questions.map((question) => (
                        <button
                          type="button"
                          key={question}
                          onClick={() => void sendPrompt(question)}
                          className="w-full rounded-2xl border border-white/10 bg-slate-900/70 px-4 py-3 text-left text-sm text-slate-200 transition hover:border-sky-300/35 hover:bg-slate-900"
                        >
                          {question}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rounded-[28px] border border-white/8 bg-white/5 p-4">
                  <div className="mb-4 flex items-center gap-3">
                    <div className="rounded-2xl border border-fuchsia-300/20 bg-fuchsia-300/12 p-2 text-fuchsia-100">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold">结构大纲</h3>
                      <p className="text-sm text-slate-300">每个 section 都可以继续追问或做笔记。</p>
                    </div>
                  </div>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {activeDocument.outline.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-white/8 bg-slate-900/65 p-4"
                      >
                        <p className="font-medium text-white">{item.title}</p>
                        <p className="mt-2 text-sm leading-6 text-slate-300">{item.summary}</p>
                        <p className="mt-3 text-xs uppercase tracking-[0.24em] text-slate-500">
                          {item.chunkIds.length} 个片段
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-[28px] border border-white/8 bg-white/5 p-4">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="rounded-2xl border border-amber-300/20 bg-amber-300/12 p-2 text-amber-100">
                        <FileCode2 className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold">阅读片段</h3>
                        <p className="text-sm text-slate-300">
                          选中多个片段后，右侧 AI 会自动带上这些上下文。
                        </p>
                      </div>
                    </div>
                    <Pill active={selectedChunks.length > 0}>
                      已选中 {selectedChunks.length} 个片段
                    </Pill>
                  </div>

                  <div className="space-y-3">
                    {activeDocument.chunks.map((chunk) => (
                      <button
                        type="button"
                        key={chunk.id}
                        onClick={() => toggleChunk(chunk.id)}
                        className={clsx(
                          "w-full rounded-2xl border p-4 text-left transition",
                          selectedChunkIds.includes(chunk.id)
                            ? "border-emerald-300/35 bg-emerald-400/10"
                            : "border-white/8 bg-slate-900/65 hover:border-white/16 hover:bg-slate-900/85",
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="font-medium text-white">{chunk.section}</p>
                          <div className="flex flex-wrap gap-2">
                            {chunk.keywords.map((keyword) => (
                              <span
                                key={keyword}
                                className="rounded-full border border-white/10 px-2 py-1 text-xs text-slate-300"
                              >
                                {keyword}
                              </span>
                            ))}
                          </div>
                        </div>
                        <p className="mt-2 text-sm text-sky-100/85">{chunk.summary}</p>
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                          {chunk.content}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-[680px] flex-col items-center justify-center rounded-[28px] border border-dashed border-white/10 bg-white/4 px-8 text-center">
                <div className="rounded-[28px] border border-sky-300/20 bg-sky-300/10 p-4 text-sky-100">
                  <BookOpenPlaceholder />
                </div>
                <h2 className="mt-6 text-3xl font-semibold">让任何内容进入可思考状态</h2>
                <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300">
                  左侧导入 PDF、网页、Markdown、代码、DOCX 或直接粘贴内容。OmniRead
                  会把它整理成结构、关键点和可提问的阅读片段。
                </p>
              </div>
            )}
          </section>

          <aside className="space-y-4 rounded-[30px] border border-white/10 bg-slate-950/55 p-4 shadow-[0_30px_90px_rgba(2,8,23,0.35)] backdrop-blur-xl">
            <section className="rounded-[28px] border border-white/8 bg-white/5 p-4">
              <div className="mb-4 flex items-center gap-3">
                <div className="rounded-2xl border border-sky-300/20 bg-sky-300/12 p-2 text-sky-100">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">开源 AI 配置</h2>
                  <p className="text-sm text-slate-300">
                    可接 OpenAI 兼容接口，也可不配，直接用本地启发式模式。
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <input
                  value={aiConfig.baseUrl}
                  onChange={(event) =>
                    setAiConfig((current) => ({ ...current, baseUrl: event.target.value }))
                  }
                  placeholder="Base URL，例如 http://localhost:11434/v1"
                  className="w-full rounded-2xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-sky-300/35"
                />
                <input
                  value={aiConfig.model}
                  onChange={(event) =>
                    setAiConfig((current) => ({ ...current, model: event.target.value }))
                  }
                  placeholder="模型名，例如 llama3.1:8b / qwen2.5"
                  className="w-full rounded-2xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-sky-300/35"
                />
                <input
                  value={aiConfig.apiKey}
                  onChange={(event) =>
                    setAiConfig((current) => ({ ...current, apiKey: event.target.value }))
                  }
                  placeholder="API Key，本地模型可随便填"
                  className="w-full rounded-2xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-sky-300/35"
                />
                <textarea
                  value={aiConfig.systemPrompt}
                  onChange={(event) =>
                    setAiConfig((current) => ({
                      ...current,
                      systemPrompt: event.target.value,
                    }))
                  }
                  rows={3}
                  className="w-full rounded-2xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-sky-300/35"
                />
              </div>
            </section>

            <section className="rounded-[28px] border border-white/8 bg-white/5 p-4">
              <div className="mb-4 flex items-center gap-3">
                <div className="rounded-2xl border border-emerald-300/20 bg-emerald-300/12 p-2 text-emerald-100">
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">上下文对话</h2>
                  <p className="text-sm text-slate-300">
                    默认自动带上当前文档与选中片段。
                  </p>
                </div>
              </div>

              <div className="mb-4 flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((item) => (
                  <Pill key={item} onClick={() => void sendPrompt(item)}>
                    {item}
                  </Pill>
                ))}
              </div>

              <div className="max-h-[360px] space-y-3 overflow-auto pr-1">
                {messages.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 px-4 py-5 text-sm text-slate-400">
                    还没有对话。你可以直接问“先读哪里”或者“把当前内容拆成框架”。
                  </div>
                ) : (
                  messages.map((message) => (
                    <div
                      key={message.id}
                      className={clsx(
                        "rounded-2xl border p-4 text-sm leading-6",
                        message.role === "user"
                          ? "border-sky-300/20 bg-sky-400/10 text-sky-50"
                          : "border-white/10 bg-slate-900/70 text-slate-200",
                      )}
                    >
                      <div className="mb-2 flex items-center justify-between gap-2 text-xs uppercase tracking-[0.24em] text-slate-400">
                        <span>{message.role === "user" ? "你" : "OmniRead"}</span>
                        <span>{formatDate(message.createdAt)}</span>
                      </div>
                      <div className="whitespace-pre-wrap">{message.content}</div>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-4 rounded-2xl border border-white/10 bg-slate-950/80 p-3">
                <textarea
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  rows={4}
                  placeholder="例如：请基于当前选中片段，告诉我这部分的核心逻辑和证据链。"
                  className="w-full resize-none bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                />
                <div className="mt-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setMessages([])}
                    className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300 transition hover:border-white/20 hover:text-white"
                  >
                    <RefreshCw className="h-4 w-4" />
                    清空对话
                  </button>
                  <button
                    type="button"
                    disabled={isChatting}
                    onClick={() => void sendPrompt()}
                    className="inline-flex items-center gap-2 rounded-full border border-sky-300/25 bg-sky-400/15 px-4 py-2 text-sm font-medium text-sky-50 transition hover:bg-sky-400/25 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isChatting ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowRight className="h-4 w-4" />
                    )}
                    发送
                  </button>
                </div>
              </div>
            </section>

            <section className="rounded-[28px] border border-white/8 bg-white/5 p-4">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="rounded-2xl border border-amber-300/20 bg-amber-300/12 p-2 text-amber-100">
                    <NotebookPen className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold">阅读画布</h2>
                    <p className="text-sm text-slate-300">把有价值的东西沉淀成卡片。</p>
                  </div>
                </div>
                <Pill active={notes.length > 0}>{notes.length} 张卡片</Pill>
              </div>

              <div className="space-y-3">
                {notes.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 px-4 py-5 text-sm text-slate-400">
                    选中片段后点击“写入画布”，这里就会出现你的阅读卡片。
                  </div>
                ) : (
                  notes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded-2xl border border-white/10 bg-slate-900/70 p-4"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="font-medium text-white">{note.title}</p>
                        <span className="text-xs uppercase tracking-[0.24em] text-slate-500">
                          {formatDate(note.createdAt)}
                        </span>
                      </div>
                      <div className="whitespace-pre-wrap text-sm leading-6 text-slate-300">
                        {note.content}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <div className="rounded-[28px] border border-white/8 bg-white/5 px-4 py-3 text-sm text-slate-300">
              <span className="font-medium text-white">状态：</span> {status}
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

function BookOpenPlaceholder() {
  return (
    <div className="flex items-center gap-3">
      <FileText className="h-8 w-8" />
      <Link2 className="h-7 w-7" />
      <NotebookPen className="h-8 w-8" />
    </div>
  );
}
