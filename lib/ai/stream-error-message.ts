const GENERIC_STREAM_CLIENT_ERROR =
  "An unexpected error occurred. Please try again later.";

export function streamClientErrorMessage(error: unknown): string {
  const detailed =
    error instanceof Error && error.message.trim()
      ? error.message
      : "Stream request failed";

  return process.env.NODE_ENV === "development"
    ? detailed
    : GENERIC_STREAM_CLIENT_ERROR;
}
