export function installBrokenPipeGuard(stream: NodeJS.WriteStream): void {
  stream.on("error", (error) => {
    if (isBrokenPipeError(error)) return;
    throw error;
  });
}

export function isBrokenPipeError(error: unknown): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === "EPIPE";
}
