import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const { url } = (await request.json()) as { url?: string };

    if (!url) {
      return NextResponse.json({ error: "缺少 URL" }, { status: 400 });
    }

    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; OmniRead/1.0; +https://github.com/ReffWu)",
      },
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `抓取失败：${response.status}` },
        { status: response.status },
      );
    }

    const html = await response.text();
    const dom = new JSDOM(html, { url });
    const reader = new Readability(dom.window.document);
    const article = reader.parse();

    if (!article?.textContent) {
      return NextResponse.json(
        { error: "未能提取正文，请尝试复制文本或导入 Markdown/HTML 文件。" },
        { status: 422 },
      );
    }

    return NextResponse.json({
      title: article.title || url,
      text: article.textContent,
      excerpt: article.excerpt || "",
      byline: article.byline || "",
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "提取网页正文时发生未知错误",
      },
      { status: 500 },
    );
  }
}

