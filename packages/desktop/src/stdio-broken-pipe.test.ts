import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { installBrokenPipeGuard, isBrokenPipeError } from "./stdio-broken-pipe";

describe("stdio broken pipe guard", () => {
  it("recognizes EPIPE errors from closed stdio streams", () => {
    const error = Object.assign(new Error("write EPIPE"), { code: "EPIPE" });

    expect(isBrokenPipeError(error)).toBe(true);
    expect(isBrokenPipeError(new Error("other"))).toBe(false);
  });

  it("ignores EPIPE stream errors and preserves other stream failures", () => {
    const stream = new EventEmitter() as NodeJS.WriteStream;
    installBrokenPipeGuard(stream);

    expect(() =>
      stream.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" })),
    ).not.toThrow();
    expect(() => stream.emit("error", Object.assign(new Error("other"), { code: "EIO" }))).toThrow(
      "other",
    );
  });
});
