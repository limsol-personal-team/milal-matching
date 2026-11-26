import * as React from "react";
import { Navigate, useRoutes } from "react-router-dom";
// Public pages load with the app; everything behind login is split into chunks fetched when first opened,
// so phones at Saturday check-in don't download the admin screens
import Dashboard from "../layout/Dashboard";
import CheckInAuthPage from "../pages/public/CheckinAuthPage";
import CheckInPage from "../pages/public/CheckinPage";
import ErrorPage from "../pages/ErrorPage";
import UnauthorizedPage from "../pages/UnauthorizedPage";
import { Auth0Guard } from "../components/Auth0Guard";

const OpsDashboard = React.lazy(() => import("../layout/OpsDashboard"));
const HomePage = React.lazy(() => import("../pages/HomePage"));
const UserPage = React.lazy(() => import("../pages/UserPage"));
const MilalFriendPage = React.lazy(() => import("../pages/MilalFriendPage"));
const MatchingPage = React.lazy(() => import("../pages/MatchingPage"));
const HoursPage = React.lazy(() => import("../pages/HoursPage"));
const EmailPage = React.lazy(() => import("../pages/EmailPage"));
const CheckInQRPage = React.lazy(() => import("../pages/CheckinQRPage"));
const DeveloperPage = React.lazy(() => import("../pages/DeveloperPage"));
const ContactPage = React.lazy(() => import("../pages/ContactPage"));

const page = (element: React.ReactNode) => <React.Suspense fallback={null}>{element}</React.Suspense>;

// ----------------------------------------------------------------------

export default function Router() {
  const routes = useRoutes([
    {
      path: "/",
      element: <Dashboard />,
      children: [
        { element: <Navigate to="/ops" />, index: true },
        { path: "checkin", element: <CheckInPage /> },
        { path: "checkin-auth/:token", element: <CheckInAuthPage /> },
        { path: "404", element: <ErrorPage /> },
        { path: "401", element: <UnauthorizedPage /> },
      ],
    },
    {
      path: "/ops",
      element: page(<Auth0Guard component={OpsDashboard}/>),
      children: [
        { element: <Navigate to="/ops/home" />, index: true },
        { path: "/ops/home", element: page(<HomePage />) },
        { path: "/ops/volunteers", element: page(<UserPage />) },
        { path: "/ops/milal-friends", element: page(<MilalFriendPage />) },
        { path: "/ops/matching", element: page(<MatchingPage />) },
        { path: "/ops/volunteer-hours", element: page(<HoursPage />) },
        { path: "/ops/email", element: page(<EmailPage />) },
        { path: "/ops/checkin-qr", element: page(<CheckInQRPage />) },
        { path: "/ops/developer", element: page(<DeveloperPage />) },
        { path: "/ops/contact", element: page(<ContactPage />) }
      ],
    },
    {
      path: "*",
      element: <Navigate to="/404" />,
    },
  ]);

  return routes;
}
