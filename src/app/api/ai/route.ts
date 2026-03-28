import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

type AIRequest = {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  systemPrompt?: string;
  context?: string;
  messages?: Array<{ role: "user" | "assistant"; content: string }>;
};

export async function POST(request: NextRequest) {
  try {
    const {
      baseUrl,
      apiKey,
      model,
      systemPrompt,
      context,
      messages = [],
    } = (await request.json()) as AIRequest;

    if (!baseUrl || !apiKey || !model) {
      return NextResponse.json(
        { error: "请填写 Base URL、API Key 和 Model。" },
        { status: 400 },
      );
    }

    const normalizedBaseUrl = baseUrl.replace(/\/$/, "");
    const payloadMessages = [
      {
        role: "system",
        content:
          systemPrompt ||
          "你是 OmniRead 的开源阅读助手。请优先基于给定上下文回答，结构清晰，少说空话。",
      },
      ...(context
        ? [
            {
              role: "system" as const,
              content: `阅读上下文：\n${context}`,
            },
          ]
        : []),
      ...messages,
    ];

    const response = await fetch(`${normalizedBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: payloadMessages,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        {
          error:
            data?.error?.message ||
            data?.message ||
            `模型请求失败：${response.status}`,
        },
        { status: response.status },
      );
    }

    const content = data?.choices?.[0]?.message?.content;

    if (!content) {
      return NextResponse.json(
        { error: "模型没有返回内容。" },
        { status: 502 },
      );
    }

    return NextResponse.json({ content });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "AI 请求处理失败，请稍后再试。",
      },
      { status: 500 },
    );
  }
}
