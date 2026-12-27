import type { Env, WorkerExecutionContext } from "./env";
import {
  ApiError,
  errorResponse,
  methodNotAllowed,
  notFound,
} from "./http";
import {
  handleAdminAppointReviewer,
  handleAdminCreateCollection,
  handleAdminFeatured,
  handleAdminFeaturedPatch,
  handleAdminReorder,
  handleAdminRevokeReviewer,
  handleAdminUsers,
} from "./routes/admin";
import {
  handleApprovedCollections,
  handleApprovedPhotos,
  handleCollectionBySlug,
  handleConfig,
  handleFeaturedCollections,
  handleHealth,
  handleMe,
  handleStudioMe,
} from "./routes/public";
import { handleReviewAction, handleReviewQueue } from "./routes/review";
import { handleConfirmPhoto, handleCreateUploadUrl } from "./routes/uploads";

function decodeSegments(pathname: string): string[] {
  try {
    return pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));
  } catch {
    throw new ApiError(400, "INVALID_PATH", "请求路径编码无效。");
  }
}

async function handleApi(
  request: Request,
  env: Env,
  ctx: WorkerExecutionContext,
): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const segments = decodeSegments(url.pathname);
  // segments[0] === "api"
  const route = segments.slice(1);

  if (route.length === 1 && route[0] === "health") {
    if (method !== "GET") throw methodNotAllowed(["GET"]);
    return handleHealth(env);
  }

  if (route.length === 1 && route[0] === "config") {
    if (method !== "GET") throw methodNotAllowed(["GET"]);
    return handleConfig(request, env);
  }

  if (route.length === 1 && route[0] === "me") {
    if (method !== "GET") throw methodNotAllowed(["GET"]);
    return handleMe(request, env);
  }

  if (route.length === 2 && route[0] === "photos" && route[1] === "confirm") {
    if (method !== "POST") throw methodNotAllowed(["POST"]);
    return handleConfirmPhoto(request, env, ctx);
  }

  if (route.length === 1 && route[0] === "photos") {
    if (method !== "GET") throw methodNotAllowed(["GET"]);
    return handleApprovedPhotos(url, env);
  }

  if (route.length === 1 && route[0] === "upload-url") {
    if (method !== "POST") throw methodNotAllowed(["POST"]);
    return handleCreateUploadUrl(request, env);
  }

  if (route[0] === "collections") {
    if (route.length === 2 && route[1] === "featured") {
      if (method !== "GET") throw methodNotAllowed(["GET"]);
      return handleFeaturedCollections(env);
    }
    if (route.length === 1) {
      if (method !== "GET") throw methodNotAllowed(["GET"]);
      return handleApprovedCollections(env);
    }
    if (route.length === 2) {
      if (method !== "GET") throw methodNotAllowed(["GET"]);
      return handleCollectionBySlug(route[1], env);
    }
  }

  if (route[0] === "review") {
    if (route.length === 2 && (route[1] === "queue" || route[1] === "me")) {
      if (method !== "GET") throw methodNotAllowed(["GET"]);
      return route[1] === "me" ? handleStudioMe(request, env) : handleReviewQueue(request, env);
    }
    if (route.length === 3) {
      if (method !== "POST") throw methodNotAllowed(["POST"]);
      return handleReviewAction(request, env, route[1], route[2]);
    }
  }

  if (route[0] === "admin") {
    if (route[1] === "featured") {
      if (route.length === 2) {
        if (method !== "GET") throw methodNotAllowed(["GET"]);
        return handleAdminFeatured(request, env);
      }
      if (route.length === 3 && route[2] === "order") {
        if (method !== "PUT") throw methodNotAllowed(["PUT"]);
        return handleAdminReorder(request, env);
      }
      if (route.length === 3) {
        if (method !== "PATCH") throw methodNotAllowed(["PATCH"]);
        return handleAdminFeaturedPatch(request, env, route[2]);
      }
    }

    if (route.length === 2 && (route[1] === "reviewers" || route[1] === "users")) {
      if (route[1] === "reviewers" && method === "POST") {
        return handleAdminAppointReviewer(request, env);
      }
      if (method === "GET") return handleAdminUsers(request, env);
      throw methodNotAllowed(route[1] === "reviewers" ? ["GET", "POST"] : ["GET"]);
    }

    if (route.length === 3 && route[1] === "reviewers") {
      if (method !== "DELETE") throw methodNotAllowed(["DELETE"]);
      return handleAdminRevokeReviewer(request, env, route[2]);
    }

    if (route.length === 2 && route[1] === "collections") {
      if (method !== "POST") throw methodNotAllowed(["POST"]);
      return handleAdminCreateCollection(request, env);
    }
  }

  throw notFound("没有找到这个 API 路由。");
}

export default {
  async fetch(request: Request, env: Env, ctx: WorkerExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, ctx);
      } catch (error) {
        return errorResponse(error);
      }
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

export { handleApi };
