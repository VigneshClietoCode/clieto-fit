import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function handleApiError(error: unknown): Promise<NextResponse> {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Please check the submitted information.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "P2002" || error.code === "23505")
  ) {
    return NextResponse.json(
      { error: "That record already exists." },
      { status: 409 },
    );
  }
  const message = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : undefined;
  console.error(JSON.stringify({
    event: "api_request_failed",
    errorName: error instanceof Error ? error.name : typeof error,
    ...(code ? { errorCode: code } : {}),
    ...(process.env.NODE_ENV === "development" ? { message } : {}),
  }));
  return NextResponse.json(
    {
      error: process.env.NODE_ENV === "development"
        ? message
        : "The request could not be completed.",
    },
    { status: 500 },
  );
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError("Request body must be valid JSON.", 400);
  }
}

export async function requirePrincipal() {
  const { getPrincipal } = await import("@/lib/auth");
  const principal = await getPrincipal();
  if (!principal) throw new ApiError("Authentication required.", 401);
  return principal;
}

export function requireRoles<T extends string>(
  principal: { role: string },
  roles: readonly T[],
): void {
  if (!roles.includes(principal.role as T)) {
    throw new ApiError("You do not have permission to perform this action.", 403);
  }
}
