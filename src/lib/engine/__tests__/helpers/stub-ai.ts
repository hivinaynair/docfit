/** Stub model caller for deterministic tests (no network). */
import { setModelCaller, type ModelCaller } from "../../ai/call";

export interface StubCall {
  model: string;
  prompt: string;
  instructions: string;
  /** captions of the pictures sent, in order */
  images: string[];
}

/** Install a stub; `answer` returns the model output (or throws) per call. Returns the call log. */
export function stubAi(answer: (call: StubCall, n: number) => unknown): StubCall[] {
  const calls: StubCall[] = [];
  const caller: ModelCaller = async (o) => {
    const call = { model: o.model, prompt: o.prompt, instructions: o.instructions, images: (o.images ?? []).map((i) => i.caption ?? "") };
    calls.push(call);
    const output = answer(call, calls.length);
    return { output, inputTokens: 100, outputTokens: 50, costUsd: 0.0001 };
  };
  setModelCaller(caller);
  return calls;
}

export const restoreAi = () => setModelCaller(null);
