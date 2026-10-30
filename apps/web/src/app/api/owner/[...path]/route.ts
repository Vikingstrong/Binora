import { proxy } from "@/lib/api-proxy";
export const GET = (
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) => proxy(request, context, "owner");
export const POST = GET;
export const PUT = GET;
