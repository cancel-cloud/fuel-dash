import { handleApi } from "../../../../local/api";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = handleApiRoute;
export const POST = handleApiRoute;
export const PATCH = handleApiRoute;
export const DELETE = handleApiRoute;
function handleApiRoute(req: Request) { return handleApi(req); }
