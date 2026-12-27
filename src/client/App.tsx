import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { PageLoading } from "./components/PageStates";
import { SiteProvider } from "./context/SiteContext";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";

// Home is the critical entry and ships eagerly. Every other route, including
// the upload form and both studio workspaces, is its own on-demand chunk.
const ExplorePage = lazy(() => import("./pages/ExplorePage").then((module) => ({ default: module.ExplorePage })));
const CollectionsPage = lazy(() => import("./pages/CollectionsPage").then((module) => ({ default: module.CollectionsPage })));
const CollectionDetailPage = lazy(() => import("./pages/CollectionDetailPage").then((module) => ({ default: module.CollectionDetailPage })));
const ArtworkDetailPage = lazy(() => import("./pages/ArtworkDetailPage").then((module) => ({ default: module.ArtworkDetailPage })));
const UploadPage = lazy(() => import("./pages/UploadPage").then((module) => ({ default: module.UploadPage })));
const ReviewPage = lazy(() => import("./pages/ReviewPage").then((module) => ({ default: module.ReviewPage })));
const AdminFeaturedPage = lazy(() => import("./pages/AdminFeaturedPage").then((module) => ({ default: module.AdminFeaturedPage })));

function RouteFallback() {
  return (
    <div className="route-loading">
      <PageLoading label="正在布置展厅…" />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <SiteProvider>
        <Layout>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/explore" element={<ExplorePage />} />
              <Route path="/collections" element={<CollectionsPage />} />
              <Route path="/collections/:slug" element={<CollectionDetailPage />} />
              <Route path="/photos/:id" element={<ArtworkDetailPage />} />
              <Route path="/upload" element={<UploadPage />} />
              <Route path="/review" element={<ReviewPage />} />
              <Route path="/admin" element={<Navigate to="/admin/featured" replace />} />
              <Route path="/admin/featured" element={<AdminFeaturedPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </Layout>
      </SiteProvider>
    </BrowserRouter>
  );
}
