import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ShopProvider } from "@/hooks/use-shop";
import { InventoryProvider } from "@/hooks/use-inventory";
import Home from "@/pages/home";
import { SeoManager } from "@/components/seo-manager";
import { ScrollRestoration } from "@/components/scroll-restoration";
import { setCatalogThemeActive } from "@/lib/catalog-theme";

const NotFound = lazy(() => import("@/pages/not-found"));
const Catalog = lazy(() => import("@/pages/catalog"));
const ProductDetail = lazy(() => import("@/pages/product"));
const Cart = lazy(() => import("@/pages/cart"));
const PaymentSuccess = lazy(() => import("@/pages/payment-success"));
const PaymentFail = lazy(() => import("@/pages/payment-fail"));
const Wishlist = lazy(() => import("@/pages/wishlist"));
const Events = lazy(() => import("@/pages/events"));
// EventDetail (@/pages/event-detail) is intentionally preserved as the approved
// template for future ALTAMO lectures/events and temporarily excluded from public routes.
const Contacts = lazy(() => import("@/pages/contacts"));
const PaymentDelivery = lazy(() => import("@/pages/payment-delivery"));
const GiftCards = lazy(() => import("@/pages/gift-cards"));
const Login = lazy(() => import("@/pages/login"));
const About = lazy(() => import("@/pages/about"));
const FontsPage = import.meta.env.DEV ? lazy(() => import("@/pages/fonts")) : NotFound;
const OwnerInventory = lazy(() => import("@/pages/owner-inventory"));
const ContactsAndRequisites = lazy(() =>
  import("@/pages/legal-documents").then((m) => ({ default: m.ContactsAndRequisites })),
);
const PublicOffer = lazy(() =>
  import("@/pages/legal-documents").then((m) => ({ default: m.PublicOffer })),
);
const ReturnsAndExchanges = lazy(() =>
  import("@/pages/legal-documents").then((m) => ({ default: m.ReturnsAndExchanges })),
);
const PhotoRequestConsent = lazy(() => import("@/pages/photo-request-consent"));
const PersonalDataConsent = lazy(() => import("@/pages/personal-data-consent"));
const HolidayDeliveryPopup = lazy(() => import("@/components/holiday-delivery-popup"));

const PrivacyPolicyDraft = lazy(() => import("@/pages/privacy-policy-draft"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
    },
  },
});

const POPUP_CHUNK_DEFER_MS = 4000;
const POPUP_REMAINING_DELAY_MS = 8000;

function DeferredHolidayDeliveryPopup() {
  const [shouldLoad, setShouldLoad] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setShouldLoad(true), POPUP_CHUNK_DEFER_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!shouldLoad) return null;

  return (
    <Suspense fallback={null}>
      <HolidayDeliveryPopup delayMs={POPUP_REMAINING_DELAY_MS} />
    </Suspense>
  );
}

function CatalogThemeController() {
  const [location] = useLocation();
  const normalizedPath = location.replace(/\/+$/u, "") || "/";
  const isCatalogRoute =
    normalizedPath === "/catalog" ||
    normalizedPath.startsWith("/catalog/") ||
    normalizedPath.startsWith("/collections/");

  useLayoutEffect(() => {
    setCatalogThemeActive(isCatalogRoute);
  }, [isCatalogRoute, location]);

  return null;
}

function Router() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/catalog" component={Catalog} />
        <Route path="/catalog/:category" component={Catalog} />
        <Route path="/collections/:collection" component={Catalog} />
        <Route path="/product/:id" component={ProductDetail} />
        <Route path="/cart" component={Cart} />
        <Route path="/payment/success" component={PaymentSuccess} />
        <Route path="/payment/fail" component={PaymentFail} />
        <Route path="/wishlist" component={Wishlist} />
        <Route path="/events" component={Events} />
        <Route path="/contacts" component={Contacts} />
        <Route path="/contacts-requisites" component={ContactsAndRequisites} />
        <Route path="/payment-delivery" component={PaymentDelivery} />
        <Route path="/offer" component={PublicOffer} />
        <Route path="/returns" component={ReturnsAndExchanges} />
        <Route path="/photo-request-consent" component={PhotoRequestConsent} />
        <Route path="/personal-data-consent" component={PersonalDataConsent} />
        <Route path="/privacy" component={PrivacyPolicyDraft} />
        <Route path="/gift-cards" component={GiftCards} />
        <Route path="/login" component={Login} />
        <Route path="/about" component={About} />
        <Route path="/fonts" component={FontsPage} />
        <Route path="/owner/inventory" component={OwnerInventory} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <InventoryProvider>
        <ShopProvider>
          <TooltipProvider>
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
              <CatalogThemeController />
              <ScrollRestoration />
              <SeoManager />
              <DeferredHolidayDeliveryPopup />
              <Router />
            </WouterRouter>
            <Toaster />
          </TooltipProvider>
        </ShopProvider>
      </InventoryProvider>
    </QueryClientProvider>
  );
}

export default App;
