import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const uploadMany = vi.fn();
vi.mock("@/lib/client-image", () => ({ ACCEPT_IMAGES: "image/png", uploadMany: (...a: unknown[]) => uploadMany(...a) }));

import { BitComposer } from "./BitComposer";

const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  globalThis.URL.createObjectURL = vi.fn(() => `blob:${Math.random()}`);
  globalThis.URL.revokeObjectURL = vi.fn();
  fetchMock.mockImplementation((url: string, init?: RequestInit) =>
    Promise.resolve(new Response(JSON.stringify(init?.method === "POST" ? { id: "b1" } : { ok: true }), { status: init?.method === "POST" ? 201 : 200 })),
  );
});

function writeAndAttach() {
  render(<BitComposer />);
  fireEvent.change(screen.getByLabelText("Bit content"), { target: { value: "screens #bandup" } });
  fireEvent.change(screen.getByLabelText("Attach images"), { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
}

describe("BitComposer with images (spec: bit-images D3)", () => {
  it("비공개로 먼저 만들고, 이미지가 다 올라가면 값으로 공개 전환한다", async () => {
    uploadMany.mockResolvedValue({ failed: [], messages: [] });
    writeAndAttach();
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).private).toBe(true);
    expect(fetchMock.mock.calls[1][0]).toBe("/api/bits/b1");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ action: "private", value: false });
  });

  it("이미지가 실패하면 비공개로 남기고 Retry·Discard를 보여 준다", async () => {
    uploadMany.mockImplementation((_id: string, items: unknown[]) => Promise.resolve({ failed: items, messages: ["1 image failed to upload."] }));
    writeAndAttach();
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discard" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1); // 공개 전환은 하지 않음

    uploadMany.mockResolvedValue({ failed: [], messages: [] });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2)); // 새 글을 또 만들지 않고 공개 전환만
    expect(fetchMock.mock.calls[1][0]).toBe("/api/bits/b1");
  });
});
