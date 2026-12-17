import { lazy, Suspense } from "react";
import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ShopProvider } from "@/hooks/use-shop";
import { InventoryProvider } from "@/hooks/use-inventory";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import Catalog from "@/pages/catalog";
import ProductDetail from "@/pages/product";
import Cart from "@/pages/cart";
import Wishlist from "@/pages/wishlist";
import Events from "@/pages/events";
import EventDetail from "@/pages/event-detail";
import Contacts from "@/pages/contacts";
import PaymentDelivery from "@/pages/payment-delivery";
import GiftCards from "@/pages/gift-cards";
import Login from "@/pages/login";
import About from "@/pages/about";
import FontsPage from "@/pages/fonts";
import OwnerInventory from "@/pages/owner-inventory";
import { ContactsAndRequisites, PublicOffer, ReturnsAndExchanges } from "@/pages/legal-documents";
import PhotoRequestConsent from "@/pages/photo-request-consent";
import HolidayDeliveryPopup from "@/components/holiday-delivery-popup";
import { ScrollRestoration } from "@/components/scroll-restoration";

const PrivacyPolicyDraft = import.meta.env.DEV
  ? lazy(() => import("@/pages/privacy-policy-draft"))
  : NotFound;

const queryClient = new QueryClient();

function Router() {
  return (
    <Suspense fallback={<div className="container mx-auto px-4 py-24 text-center text-sm text-muted-foreground">Загружаем документ…</div>}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/catalog" component={Catalog} />
        <Route path="/catalog/:category" component={Catalog} />
        <Route path="/product/:id" component={ProductDetail} />
        <Route path="/cart" component={Cart} />
        <Route path="/wishlist" component={Wishlist} />
        <Route path="/events" component={Events} />
        <Route path="/events/:id" component={EventDetail} />
        <Route path="/contacts" component={Contacts} />
        <Route path="/contacts-requisites" component={ContactsAndRequisites} />
        <Route path="/payment-delivery" component={PaymentDelivery} />
        <Route path="/offer" component={PublicOffer} />
        <Route path="/returns" component={ReturnsAndExchanges} />
        <Route path="/photo-request-consent" component={PhotoRequestConsent} />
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
              <ScrollRestoration />
              <HolidayDeliveryPopup />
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
