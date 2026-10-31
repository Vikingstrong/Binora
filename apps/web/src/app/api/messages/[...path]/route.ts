import { proxy } from "@/lib/api-proxy";
export const GET = (
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) => proxy(request, context, "messages");
export const POST = GET;
