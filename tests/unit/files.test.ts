import { deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { claimedMime, formatBytes, pdfActiveContent, precheck, sniffMime } from "@/lib/files";
import { clock, playerUrl, videoSource } from "@/lib/video";

const inflate = (d: Uint8Array) => inflateSync(d);
const bytes = (s: string) => new Uint8Array(Buffer.from(s, "latin1"));

describe("allowed file types", () => {
  it("reads the real type from the first bytes", () => {
    expect(sniffMime(bytes("%PDF-1.7\n..."))).toBe("application/pdf");
    expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe("image/jpeg");
    expect(sniffMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffMime(bytes("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffMime(bytes("MZ\x90\0"))).toBeNull(); // Windows program
    expect(sniffMime(bytes("<svg xmlns="))).toBeNull();
    expect(sniffMime(bytes("PK\x03\x04"))).toBeNull(); // zip / Office
    expect(sniffMime(new Uint8Array())).toBeNull();
  });

  it("checks type and size before uploading", () => {
    expect(precheck("lesson_material", { name: "guide.pdf", type: "application/pdf", size: 1000 })).toBeNull();
    expect(precheck("lesson_material", { name: "guide.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 10 })).toMatch(/PDF, JPEG/);
    expect(precheck("lesson_material", { name: "big.pdf", type: "application/pdf", size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
    expect(precheck("lesson_material", { name: "big.png", type: "image/png", size: 6 * 1024 * 1024 })).toMatch(/5 MB/);
    expect(precheck("evidence_photo", { name: "notes.pdf", type: "application/pdf", size: 10 })).toMatch(/Photos must be/);
    expect(precheck("evidence_photo", { name: "IMG_1.HEIC", type: "image/heic", size: 10 })).toMatch(/Photos must be/);
    expect(precheck("evidence_photo", { name: "empty.jpg", type: "image/jpeg", size: 0 })).toMatch(/empty/);
  });

  it("falls back to the extension when the browser sends no type", () => {
    expect(claimedMime("IMG_2033.JPG", "")).toBe("image/jpeg");
    expect(claimedMime("x.jpg", "image/jpg")).toBe("image/jpeg");
    expect(claimedMime("guide.pdf", "")).toBe("application/pdf");
    expect(claimedMime("run.exe", "")).toBe("");
  });

  it("formats sizes", () => {
    expect(formatBytes(900)).toBe("900 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(3.5 * 1024 * 1024)).toBe("3.5 MB");
  });
});

describe("PDF active content", () => {
  it("passes plain documents", () => {
    expect(pdfActiveContent(bytes("%PDF-1.4\n1 0 obj<</Type/Catalog/OpenAction[3 0 R/Fit]>>endobj\n/URI(https://example.com)"), inflate)).toBeNull();
  });

  it("finds scripts, launch actions, attachments and forms", () => {
    expect(pdfActiveContent(bytes("%PDF-1.4 <</S/JavaScript/JS(x)>>"), inflate)).toBe("JavaScript");
    expect(pdfActiveContent(bytes("%PDF-1.4 <</S/Launch/F(cmd.exe)>>"), inflate)).toBe("Launch");
    expect(pdfActiveContent(bytes("%PDF-1.4 <</EmbeddedFiles 4 0 R>>"), inflate)).toBe("EmbeddedFiles");
    expect(pdfActiveContent(bytes("%PDF-1.4 <</XFA 9 0 R>>"), inflate)).toBe("XFA");
  });

  it("decodes escaped names and looks inside compressed streams", () => {
    expect(pdfActiveContent(bytes("%PDF-1.4 <</S/J#61va#53cript>>"), inflate)).toBe("JavaScript");
    const packed = Buffer.concat([Buffer.from("%PDF-1.5\n1 0 obj<</Filter/FlateDecode>>stream\n"), deflateSync("<</AA<</O<</JS 5 0 R>>>>>>"), Buffer.from("\nendstream")]);
    expect(pdfActiveContent(new Uint8Array(packed), inflate)).toBe("JS");
  });
});

describe("in-app video", () => {
  it("builds a privacy-enhanced player URL that resumes and keeps to the channel", () => {
    const yt = videoSource("https://youtu.be/AbCdEf12345")!;
    expect(yt.provider).toBe("youtube");
    const url = new URL(playerUrl(yt, "https://academy.example", 125));
    expect(url.hostname).toBe("www.youtube-nocookie.com");
    expect(url.searchParams.get("rel")).toBe("0");
    expect(url.searchParams.get("start")).toBe("125");
    expect(url.searchParams.get("enablejsapi")).toBe("1");
    expect(url.searchParams.get("origin")).toBe("https://academy.example");
    expect(new URL(playerUrl(yt, "https://a.example", 0)).searchParams.has("start")).toBe(false);
    expect(playerUrl(videoSource("https://vimeo.com/123456789")!, "https://a.example", 61)).toBe("https://player.vimeo.com/video/123456789?dnt=1&api=1#t=61s");
    expect(videoSource("https://evil.example/watch?v=x")).toBeNull();
  });

  it("formats the resume point", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(222)).toBe("3:42");
    expect(clock(3723)).toBe("1:02:03");
  });
});
