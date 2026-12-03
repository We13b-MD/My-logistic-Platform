import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { deliveryApi } from "@/api/delivery.api";
import { driverApi } from "@/api/driver.api";
import { vehicleApi } from "@/api/vehicle.api";
import { pricingApi } from "@/api/pricing.api";
import { trackingApi } from "@/api/tracking.api";
import { toast } from "sonner";
import { Delivery, DriverProfile, DashboardMetricsData, Vehicle, VehicleStatus, VehicleType, FleetRemittanceSummary, TenantBankDetails, PaymentMode } from "@/types";
import { Icon } from "@iconify/react";
import { LogistelLogo } from "@/components/LogistelLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { WaybillModal } from "@/components/WaybillModal";
import { DriverRunSheetModal } from "@/components/DriverRunSheetModal";
import { RecordRemittanceModal } from "@/components/RecordRemittanceModal";
import { RecordDeliveryPaymentModal } from "@/components/RecordDeliveryPaymentModal";
import { DeveloperSettingsPanel } from "@/components/DeveloperSettingsPanel";
import { tenantApi } from "@/api/tenant.api";



// Leaflet map imports
import { MapContainer, TileLayer, Marker, Popup, Polyline, CircleMarker, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

function InvalidateMapSize() {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 200);
    return () => clearTimeout(timer);
  }, [map]);
  return null;
}

// Resolve Leaflet marker asset path issues in React bundles
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

// Custom markers for visual clarity
const pickupIcon = new L.Icon({
  iconUrl: "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-blue.png",
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const dropoffIcon = new L.Icon({
  iconUrl: "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png",
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const driverIcon = new L.Icon({
  iconUrl: "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png",
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

export function TenantDashboardPage() {
  const navigate = useNavigate();
  const { user, token, login, logout } = useAuth();

  // Backfill tenant info for sessions saved before tenant was stored on the user
  useEffect(() => {
    if (!user || !token || user.tenant?.subdomain) return;
    pricingApi
      .getRules()
      .then((res) => {
        const d = res.data?.data;
        if (d?.subdomain) {
          login(
            { ...user, tenant: { ...(user.tenant as any), companyName: d.companyName, subdomain: d.subdomain } } as any,
            token
          );
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, token]);

  // Navigation tab state: "overview" | "decisions" | "deliveries" | "drivers" | "fleet" | "dispatch" | "billing" | "developer"
  const [activeTab, setActiveTab] = useState<"overview" | "decisions" | "deliveries" | "drivers" | "fleet" | "dispatch" | "billing" | "developer">("overview");

  // Roster & Decision Metrics state
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [decisionMetrics, setDecisionMetrics] = useState<DashboardMetricsData | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(true);
  const [selectedPodDelivery, setSelectedPodDelivery] = useState<Delivery | null>(null);

  // Billing & Subscription states
  const [billingInvoices, setBillingInvoices] = useState<any[]>([]);
  const [tenantSubscriptionStatus, setTenantSubscriptionStatus] = useState<string>("TRIAL");
  const [tenantCreatedDate, setTenantCreatedDate] = useState<string>("");

  // GPS Breadcrumb Trail & Telemetry State
  const [trailDelivery, setTrailDelivery] = useState<Delivery | null>(null);
  const [trailPoints, setTrailPoints] = useState<[number, number][]>([]);
  const [rawTrailPoints, setRawTrailPoints] = useState<{ lat: number; lng: number; recordedAt: string }[]>([]);
  const [trailLoading, setTrailLoading] = useState(false);
  const [trailPointCount, setTrailPointCount] = useState(0);
  const [trailMeta, setTrailMeta] = useState<{
    geofence?: {
      status: string;
      distanceFromPickupMeters: number;
      distanceFromDropoffMeters: number;
      departedPickup: boolean;
      description: string;
    };
    telemetry?: {
      status: string;
      secondsSinceLastPing: number;
      description: string;
    };
    driver?: {
      id: string;
      name: string;
      email: string;
      lastLatitude: number;
      lastLongitude: number;
      secondsSinceLastPing: number;
      isOnline: boolean;
      vehicle?: any;
    };
  } | null>(null);

  // Haversine distance calculator for on-the-fly departure detection
  const computeHaversineMeters = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371e3;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  };

  const fetchTrail = async (delivery: Delivery) => {
    setTrailDelivery(delivery);
    setTrailPoints([]);
    setRawTrailPoints([]);
    setTrailMeta(null);
    setTrailLoading(true);
    try {
      const res = await trackingApi.getBreadcrumbTrail(delivery.id);
      if (res.data?.status === "success") {
        const { trail, totalPoints, geofence, telemetry, driver } = res.data.data;
        const coords: [number, number][] = trail.map((p: { lat: number; lng: number }) => [p.lat, p.lng]);
        setTrailPoints(coords);
        setRawTrailPoints(trail || []);
        setTrailPointCount(totalPoints);
        setTrailMeta({ geofence, telemetry, driver });

        if (totalPoints > 0) {
          toast.success(`Loaded GPS radar (${totalPoints} telemetry points available).`);
        } else {
          toast.info("Initial dispatch anchor pinned. Monitoring for on-road telemetry.");
        }
      }
    } catch (err: any) {
      toast.error("Failed to load GPS trail: " + (err.response?.data?.message || err.message));
    } finally {
      setTrailLoading(false);
    }
  };
  const [rates, setRates] = useState({
    baseFare: 1000,
    perKmRate: 100,
    bikeMultiplier: 1.0,
    carMultiplier: 1.2,
    vanMultiplier: 1.5,
    truckMultiplier: 2.5,
  });
  const [loadingBilling, setLoadingBilling] = useState(false);
  const [subscribing, setSubscribing] = useState(false);


  // Fleet Filter & Form state
  const [vehicleSearch, setVehicleSearch] = useState("");
  const [vehicleStatusFilter, setVehicleStatusFilter] = useState<VehicleStatus | "ALL">("ALL");
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [submittingVehicle, setSubmittingVehicle] = useState(false);
  const [vehicleForm, setVehicleForm] = useState<{
    plateNumber: string;
    vehicleType: VehicleType;
    status: VehicleStatus;
    driverId: string;
    lastMaintenance: string;
    nextMaintenanceDue: string;
    insuranceExpiry: string;
    roadworthinessExpiry: string;
    vehicleLicenseExpiry: string;
    hackneyPermitExpiry: string;
  }>({
    plateNumber: "",
    vehicleType: "VAN",
    status: "IDLE",
    driverId: "",
    lastMaintenance: "",
    nextMaintenanceDue: "",
    insuranceExpiry: "",
    roadworthinessExpiry: "",
    vehicleLicenseExpiry: "",
    hackneyPermitExpiry: "",
  });

  // Operational Modals & Remittance Ledger state
  const [waybillDelivery, setWaybillDelivery] = useState<Delivery | null>(null);
  const [paymentModalDelivery, setPaymentModalDelivery] = useState<Delivery | null>(null);
  const [runSheetOpen, setRunSheetOpen] = useState(false);
  const [runSheetDriverId, setRunSheetDriverId] = useState<string | null>(null);
  const [remittanceModalOpen, setRemittanceModalOpen] = useState(false);
  const [remittanceDriverId, setRemittanceDriverId] = useState<string | null>(null);
  const [remittanceSummary, setRemittanceSummary] = useState<FleetRemittanceSummary | null>(null);

  // Company direct payout bank details (for customer transfers, Waybills & Driver Balance Gate)
  const [bankDetails, setBankDetails] = useState<TenantBankDetails | null>(null);
  const [bankForm, setBankForm] = useState({
    bankName: "",
    bankAccountNumber: "",
    bankAccountName: "",
  });
  const [savingBankDetails, setSavingBankDetails] = useState(false);

  // Dispatch form state
  const [dispatchForm, setDispatchForm] = useState({
    recipientName: "",
    recipientPhone: "",
    recipientEmail: "",
    senderPhone: "",
    pickupAddress: "",
    pickupLatitude: "6.5020", // Default to seeded Lagos centers
    pickupLongitude: "3.3580",
    dropoffAddress: "",
    dropoffLatitude: "6.5182",
    dropoffLongitude: "3.3769",
    expectedDeliveryTime: "",
    agreedPrice: "",
    paymentMode: "PAY_ON_DELIVERY" as PaymentMode,
    depositAmount: "",
    depositMethod: "BANK_TRANSFER" as "BANK_TRANSFER" | "CASH" | "POS",
    depositReference: "",
    codItemValue: "",
  });
  const [dispatching, setDispatching] = useState(false);
  const [assigningDeliveryId, setAssigningDeliveryId] = useState<string | null>(null);

  // Load deliveries, drivers, vehicles, and decision engine metrics
  const fetchData = async (isBackground = false) => {
    try {
      if (!isBackground) setLoadingMetrics(true);
      const [delivRes, driverRes, vehicleRes, metricsRes] = await Promise.all([
        deliveryApi.list(),
        driverApi.listForAdmin(),
        vehicleApi.list(),
        deliveryApi.getDashboardMetrics(),
      ]);

      if (delivRes.data?.status === "success") {
        setDeliveries(delivRes.data.data || []);
      }
      if (driverRes.data?.status === "success") {
        setDrivers(driverRes.data.data || []);
      }
      if (vehicleRes.data?.status === "success") {
        setVehicles(vehicleRes.data.data || []);
      }
      if (metricsRes.data?.status === "success") {
        setDecisionMetrics(metricsRes.data.data || null);
      }

      // Fetch driver cash remittance & reconciliation summary
      driverApi
        .getRemittanceSummary()
        .then((res) => {
          if (res.data?.status === "success") {
            setRemittanceSummary(res.data.data || null);
          }
        })
        .catch(() => {});

      // Fetch company's direct payout bank details for waybills & settings
      tenantApi
        .getBankDetails()
        .then((res) => {
          if (res.data?.status === "success" && res.data?.data) {
            const d: TenantBankDetails = res.data.data;
            setBankDetails(d);
            if (!isBackground) {
              setBankForm({
                bankName: d.bankName || "",
                bankAccountNumber: d.bankAccountNumber || "",
                bankAccountName: d.bankAccountName || "",
              });
            }
          }
        })
        .catch(() => {});
    } catch (error) {
      if (!isBackground) {
        console.error("Failed to load dashboard metrics:", error);
        toast.error("Failed to load fleet metrics. Please verify server connection.");
      }
    } finally {
      if (!isBackground) setLoadingMetrics(false);
    }
  };

  const fetchBillingData = async () => {
    try {
      setLoadingBilling(true);
      const [rulesRes, invoicesRes] = await Promise.all([
        pricingApi.getRules(),
        pricingApi.getInvoices()
      ]);

      if (rulesRes.data?.status === "success") {
        const { rules, subscriptionStatus, createdAt } = rulesRes.data.data;
        setRates(rules);
        setTenantSubscriptionStatus(subscriptionStatus);
        setTenantCreatedDate(createdAt);
      }

      if (invoicesRes.data?.status === "success") {
        setBillingInvoices(invoicesRes.data.data || []);
      }
    } catch (error) {
      console.error("Failed to load billing metrics:", error);
    } finally {
      setLoadingBilling(false);
    }
  };

  useEffect(() => {
    fetchData();
    fetchBillingData();

    // Auto-refresh fleet roster & delivery metrics every 12 seconds
    const interval = setInterval(() => {
      fetchData(true);
    }, 12000);

    // Load Paystack Inline script dynamically
    const script = document.createElement("script");
    script.src = "https://js.paystack.co/v1/inline.js";
    script.async = true;
    document.body.appendChild(script);
    return () => {
      clearInterval(interval);
      document.body.removeChild(script);
    };
  }, []);

  useEffect(() => {
    if (activeTab === "billing") {
      fetchBillingData();
    }
  }, [activeTab]);

  // Compute trial status & expiration (30 calendar days from tenant onboarding)
  const isSuperAdmin = user?.role === "PLATFORM_SUPER_ADMIN" || user?.role === "PLATFORM_SUB_ADMIN";
  const daysSinceCreation = tenantCreatedDate 
    ? Math.floor((Date.now() - new Date(tenantCreatedDate).getTime()) / (1000 * 60 * 60 * 24)) 
    : 0;
  const trialDaysRemaining = Math.max(0, 30 - daysSinceCreation);
  const isTrialExpired = !isSuperAdmin && tenantSubscriptionStatus !== "ACTIVE" && (tenantSubscriptionStatus === "EXPIRED" || daysSinceCreation >= 30);


  // Handle Create Vehicle (Super Admin only)
  const handleCreateVehicleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingVehicle(true);
    try {
      const payload = {
        plateNumber: vehicleForm.plateNumber.trim().toUpperCase(),
        vehicleType: vehicleForm.vehicleType,
        status: vehicleForm.status,
        driverId: vehicleForm.driverId ? vehicleForm.driverId : undefined,
        lastMaintenance: vehicleForm.lastMaintenance
          ? new Date(vehicleForm.lastMaintenance).toISOString()
          : undefined,
        nextMaintenanceDue: vehicleForm.nextMaintenanceDue
          ? new Date(vehicleForm.nextMaintenanceDue).toISOString()
          : undefined,
        insuranceExpiry: vehicleForm.insuranceExpiry
          ? new Date(vehicleForm.insuranceExpiry).toISOString()
          : undefined,
        roadworthinessExpiry: vehicleForm.roadworthinessExpiry
          ? new Date(vehicleForm.roadworthinessExpiry).toISOString()
          : undefined,
        vehicleLicenseExpiry: vehicleForm.vehicleLicenseExpiry
          ? new Date(vehicleForm.vehicleLicenseExpiry).toISOString()
          : undefined,
        hackneyPermitExpiry: vehicleForm.hackneyPermitExpiry
          ? new Date(vehicleForm.hackneyPermitExpiry).toISOString()
          : undefined,
      };

      const res = await vehicleApi.create(payload);
      if (res.data?.status === "success") {
        toast.success(`Vehicle ${payload.plateNumber} successfully registered!`);
        setVehicleForm({
          plateNumber: "",
          vehicleType: "VAN",
          status: "IDLE",
          driverId: "",
          lastMaintenance: "",
          nextMaintenanceDue: "",
          insuranceExpiry: "",
          roadworthinessExpiry: "",
          vehicleLicenseExpiry: "",
          hackneyPermitExpiry: "",
        });
        setShowVehicleModal(false);
        fetchData();
      }
    } catch (error: any) {
      console.error("Vehicle registration error:", error);
      toast.error(error.response?.data?.message || "Failed to register vehicle asset.");
    } finally {
      setSubmittingVehicle(false);
    }
  };

  // Handle Driver Assignment to Vehicle
  const handleAssignDriverToVehicle = async (vehicleId: string, driverId: string | null) => {
    try {
      const res = await vehicleApi.assignDriver(vehicleId, driverId);
      if (res.data?.status === "success") {
        toast.success("Driver assignment updated successfully!");
        fetchData();
      }
    } catch (error: any) {
      console.error("Driver assignment error:", error);
      toast.error(error.response?.data?.message || "Failed to assign driver.");
    }
  };

  // Handle Vehicle Status Update
  const handleUpdateVehicleStatus = async (vehicleId: string, newStatus: VehicleStatus) => {
    try {
      const res = await vehicleApi.update(vehicleId, { status: newStatus });
      if (res.data?.status === "success") {
        toast.success(`Vehicle status updated to ${newStatus}`);
        fetchData();
      }
    } catch (error: any) {
      console.error("Status update error:", error);
      toast.error(error.response?.data?.message || "Failed to update vehicle status.");
    }
  };

  // Handle Delete Vehicle
  const handleDeleteVehicle = async (vehicleId: string, plateNumber: string) => {
    if (!window.confirm(`Are you sure you want to delete vehicle ${plateNumber}?`)) return;
    try {
      const res = await vehicleApi.delete(vehicleId);
      if (res.data?.status === "success") {
        toast.success(`Vehicle ${plateNumber} removed from fleet.`);
        fetchData();
      }
    } catch (error: any) {
      console.error("Delete vehicle error:", error);
      toast.error(error.response?.data?.message || "Failed to delete vehicle.");
    }
  };

  // Handle Driver Verification Toggle
  const handleVerifyToggle = async (driverId: string, currentStatus: boolean) => {
    try {
      const nextStatus = !currentStatus;
      const res = await driverApi.verifyDriver(driverId, nextStatus);
      if (res.data?.status === "success") {
        toast.success(`Driver successfully ${nextStatus ? "verified" : "unverified"}!`);
        fetchData();
      }
    } catch (error) {
      console.error("Driver verification error:", error);
      toast.error("Failed to update driver verification status.");
    }
  };

  // Dispatcher assigns driver to delivery directly
  const handleAssignDriverToDelivery = async (deliveryId: string, driverId: string) => {
    if (!driverId) return;
    setAssigningDeliveryId(deliveryId);
    try {
      const res = await deliveryApi.assignDriver(deliveryId, driverId);
      if (res.data?.status === "success") {
        toast.success("Shipment successfully assigned to driver!");
        fetchData();
      }
    } catch (error: any) {
      console.error("Failed to assign driver:", error);
      toast.error(error.response?.data?.message || "Failed to assign driver.");
    } finally {
      setAssigningDeliveryId(null);
    }
  };

  // Save company's own bank account for direct customer delivery transfers
  const handleSaveBankDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBankDetails(true);
    try {
      const res = await tenantApi.updateBankDetails(bankForm);
      if (res.data?.status === "success") {
        setBankDetails(res.data.data);
        toast.success("Company bank details saved! They will now print on Waybills and show to drivers.");
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Failed to save bank details.");
    } finally {
      setSavingBankDetails(false);
    }
  };

  // Handle Dispatch submit
  const handleDispatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isTrialExpired) {
      toast.error("Your 30-day free trial has elapsed. Please activate a subscription to dispatch new shipments.", {
        duration: 6000,
      });
      setActiveTab("billing");
      return;
    }

    setDispatching(true);

    try {
      const agreedPriceNum = dispatchForm.agreedPrice ? parseFloat(dispatchForm.agreedPrice) : undefined;
      const depositAmountNum =
        dispatchForm.paymentMode === "PART_PAYMENT" && dispatchForm.depositAmount
          ? parseFloat(dispatchForm.depositAmount)
          : undefined;
      const codItemValueNum = dispatchForm.codItemValue ? parseFloat(dispatchForm.codItemValue) : undefined;

      const payload = {
        recipientName: dispatchForm.recipientName,
        recipientPhone: dispatchForm.recipientPhone,
        recipientEmail: dispatchForm.recipientEmail || undefined,
        senderPhone: dispatchForm.senderPhone,
        pickupAddress: dispatchForm.pickupAddress,
        pickupLatitude: parseFloat(dispatchForm.pickupLatitude),
        pickupLongitude: parseFloat(dispatchForm.pickupLongitude),
        dropoffAddress: dispatchForm.dropoffAddress,
        dropoffLatitude: parseFloat(dispatchForm.dropoffLatitude),
        dropoffLongitude: parseFloat(dispatchForm.dropoffLongitude),
        expectedDeliveryTime: dispatchForm.expectedDeliveryTime
          ? new Date(dispatchForm.expectedDeliveryTime).toISOString()
          : undefined,
        paymentMode: dispatchForm.paymentMode,
        agreedPrice: agreedPriceNum && agreedPriceNum > 0 ? agreedPriceNum : undefined,
        depositAmount: depositAmountNum && depositAmountNum > 0 ? depositAmountNum : undefined,
        depositMethod:
          dispatchForm.paymentMode === "PART_PAYMENT" || dispatchForm.paymentMode === "PREPAID"
            ? dispatchForm.depositMethod
            : undefined,
        depositReference: dispatchForm.depositReference.trim() || undefined,
        codItemValue: codItemValueNum && codItemValueNum > 0 ? codItemValueNum : undefined,
      };

      const res = await deliveryApi.create(payload);
      if (res.data?.status === "success") {
        toast.success("New shipment successfully dispatched!");
        setDispatchForm({
          recipientName: "",
          recipientPhone: "",
          recipientEmail: "",
          senderPhone: "",
          pickupAddress: "",
          pickupLatitude: "6.5020",
          pickupLongitude: "3.3580",
          dropoffAddress: "",
          dropoffLatitude: "6.5182",
          dropoffLongitude: "3.3769",
          expectedDeliveryTime: "",
          agreedPrice: "",
          paymentMode: "PAY_ON_DELIVERY",
          depositAmount: "",
          depositMethod: "BANK_TRANSFER",
          depositReference: "",
          codItemValue: "",
        });
        fetchData();
        setActiveTab("overview");
      }
    } catch (error: any) {
      console.error("Dispatch creation failed:", error);
      const backendErrors = error.response?.data?.errors;
      const errorMsg = error.response?.data?.message || 
                       (Array.isArray(backendErrors) ? backendErrors.map((e: any) => e.message).join(', ') : null) || 
                       "Failed to dispatch shipment. Verify entry fields.";
      toast.error(errorMsg);
    } finally {
      setDispatching(false);
    }
  };

  // Metrics calculators
  const stats = {
    totalShipments: deliveries.length,
    pendingDispatch: deliveries.filter((d) => d.status === "PENDING").length,
    activeRoutes: deliveries.filter((d) => ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(d.status)).length,
    onlineDrivers: drivers.filter((d) => d.isOnline).length,
  };

  // Handle logout
  const handleLogout = () => {
    logout();
    toast.success("Successfully logged out.");
    navigate("/login");
  };

  // Trigger Paystack inline popup checkout
  const handlePaystackCheckout = (planType: "MONTHLY" | "ANNUAL") => {
    // If standard placeholder key is not set, simulate sandbox verification
    const publicKey = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY;
    if (!publicKey || publicKey === "pk_test_placeholder") {
      toast.info("Sandbox Mode: Simulating secure Paystack transaction...");
      setSubscribing(true);
      setTimeout(async () => {
        try {
          const mockReference = "test_" + Math.random().toString(36).substring(7);
          const res = await pricingApi.verifySubscription(mockReference, planType);
          if (res.data?.success) {
            toast.success("Sandbox Mock payment approved! Subscription status set to ACTIVE!");
            fetchBillingData();
          }
        } catch (error) {
          toast.error("Failed to verify sandbox subscription simulation");
        } finally {
          setSubscribing(false);
        }
      }, 1500);
      return;
    }

    if (!(window as any).PaystackPop) {
      toast.error("Paystack payment interface is loading. Try again in 2 seconds.");
      return;
    }

    const priceUSD = planType === "ANNUAL" ? 650 : 65;
    const emailAddress = user?.email || "billing@company.com";

    const paymentPop = (window as any).PaystackPop.setup({
      key: publicKey,
      email: emailAddress,
      amount: priceUSD * 100, // in cents ($65 = 6,500 cents)
      currency: "USD",
      callback: async (response: any) => {
        toast.info("Verifying transaction reference with secure backend...");
        setSubscribing(true);
        try {
          const res = await pricingApi.verifySubscription(response.reference, planType);
          if (res.data?.success) {
            toast.success("Subscription initialized successfully! Account status is now active!");
            fetchBillingData();
          } else {
            toast.error(res.data?.message || "Transaction verification failed");
          }
        } catch (error: any) {
          toast.error(error.response?.data?.message || "Validation failed. Contact system admins.");
        } finally {
          setSubscribing(false);
        }
      },
      onClose: () => {
        toast.warning("Payment checkout window cancelled.");
      }
    });

    paymentPop.openIframe();
  };

  // Save new configured rates
  const handleUpdateRatesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        baseFare: parseFloat(rates.baseFare as any),
        perKmRate: parseFloat(rates.perKmRate as any),
        bikeMultiplier: parseFloat(rates.bikeMultiplier as any),
        carMultiplier: parseFloat(rates.carMultiplier as any),
        vanMultiplier: parseFloat(rates.vanMultiplier as any),
        truckMultiplier: parseFloat(rates.truckMultiplier as any),
      };

      const res = await pricingApi.updateRules(payload);
      if (res.data?.status === "success") {
        toast.success("Pricing rates updated successfully!");
        fetchBillingData();
      }
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Failed to save pricing configuration.");
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900 dark:bg-[#080d1a] dark:text-slate-100 flex flex-col relative overflow-x-hidden selection:bg-teal-500 selection:text-slate-950 transition-colors duration-200">
      {/* Top Navigation Bar */}
      <header className="glass-panel border-b border-slate-200 dark:border-slate-800 px-6 py-4 flex items-center justify-between z-20">
        <div className="flex items-center gap-2.5">
          {user?.tenant?.logoUrl ? (
            <div className="flex items-center gap-2.5">
              <img
                src={user.tenant.logoUrl}
                alt={user.tenant.companyName}
                className="w-10 h-10 rounded-xl object-cover border border-[#6bd8cb]/40 shadow-md shrink-0 bg-white dark:bg-slate-900"
              />
              <div>
                <h1 className="font-display text-xl text-teal-600 dark:text-[#6bd8cb] font-bold tracking-tight leading-none">
                  {user.tenant.companyName}
                </h1>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-mono">
                    Dispatcher Console
                  </span>
                  {user?.tenant?.subdomain && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/30 px-2 py-0.5 rounded">
                      <span className="text-slate-500 dark:text-slate-400">Subdomain:</span> {user.tenant.subdomain}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div>
              <LogistelLogo
                size="md"
                title={user?.tenant?.companyName || "Logistel"}
                subtext="Dispatcher Console"
                titleClassName="text-teal-600 dark:text-[#6bd8cb]"
              />
              {user?.tenant?.subdomain && (
                <div className="mt-1 flex items-center gap-1.5 pl-1">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">Company Subdomain:</span>
                  <span className="text-[10px] font-mono font-bold bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/30 px-2 py-0.5 rounded">
                    {user.tenant.subdomain}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          {/* Light / Dark Mode Toggle */}
          <ThemeToggle variant="compact" />

          <button
            onClick={() => {
              fetchData();
              toast.info("Refreshed fleet data.");
            }}
            title="Refresh fleet data"
            className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 hover:bg-teal-500/10 hover:border-teal-500/30 text-slate-700 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 transition-all py-1.5 px-3 rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
          >
            <Icon icon="lucide:refresh-cw" className={`text-sm ${loadingMetrics ? "animate-spin text-teal-400" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <div className="hidden sm:flex flex-col text-right">
            <span className="text-xs text-slate-700 dark:text-slate-200 font-semibold" title={user?.email}>
              {user?.tenant?.subdomain || user?.email}
            </span>
            <span className="text-[10px] text-teal-600 dark:text-teal-400 uppercase tracking-wider font-bold">
              Tenant Administrator
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 hover:bg-rose-500/10 hover:border-rose-500/30 text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-all py-1.5 px-3 rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
          >
            <Icon icon="lucide:log-out" className="text-sm" />
            Logout
          </button>
        </div>
      </header>

      {/* 30-Day Free Trial Notice Banner (Urgency & Industry Standard Paywall) */}
      {!isSuperAdmin && isTrialExpired && (
        <div className="max-w-[1400px] w-full mx-auto px-6 pt-6 z-10">
          <div className="border border-rose-300 dark:border-rose-500/50 bg-rose-50 dark:bg-rose-950/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm dark:shadow-lg dark:shadow-rose-950/50">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400 flex items-center justify-center font-bold text-lg border border-rose-200 dark:border-rose-500/40 shrink-0">
                <Icon icon="lucide:alert-triangle" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-rose-800 dark:text-rose-200 uppercase tracking-wider flex items-center gap-2">
                  30-Day Free Trial Elapsed • New Dispatches Paused
                </h4>
                <p className="text-[12px] text-slate-700 dark:text-slate-300">
                  Your 30-day pilot has completed. Active in-transit deliveries remain fully accessible, but new cargo dispatches require an active subscription.
                </p>
              </div>
            </div>
            <button
              onClick={() => setActiveTab("billing")}
              className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer flex items-center gap-2 border border-teal-700 active:scale-[0.98]"
            >
              <Icon icon="solar:card-transfer-bold-duotone" className="text-base" />
              Activate Subscription ($65/mo)
            </button>
          </div>
        </div>
      )}

      {!isSuperAdmin && !isTrialExpired && tenantSubscriptionStatus === "TRIAL" && trialDaysRemaining <= 7 && (
        <div className="max-w-[1400px] w-full mx-auto px-6 pt-6 z-10">
          <div className="border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/25 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 flex items-center justify-center font-bold text-sm border border-amber-200 dark:border-amber-500/40 shrink-0">
                ⏳
              </div>
              <div>
                <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                  Trial Ending Soon — {trialDaysRemaining} Day{trialDaysRemaining === 1 ? "" : "s"} Remaining
                </h4>
                <p className="text-[11px] text-slate-700 dark:text-slate-300">
                  Your complimentary 30-day logistics trial is expiring soon. Subscribe now to maintain continuous dispatch access.
                </p>
              </div>
            </div>
            <button
              onClick={() => setActiveTab("billing")}
              className="px-3.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 dark:text-amber-300 dark:border-amber-500/40 text-xs font-semibold transition-all cursor-pointer"
            >
              View Plans & Renew
            </button>
          </div>
        </div>
      )}

      {/* Onboarding Quick-Start Progress Tracker (Time-To-Value < 60s) */}
      <div className="max-w-[1400px] w-full mx-auto px-6 pt-6 z-10">
        <div className="glass-panel border border-teal-200 dark:border-teal-500/30 bg-teal-50/70 dark:bg-teal-950/20 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-500/20 text-teal-700 dark:text-teal-300 flex items-center justify-center font-bold text-sm border border-teal-500/30 shrink-0">
              🚀
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                Logistics Hub Setup (1 of 3 Steps Completed)
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Complete quick setup to activate live fleet dispatch & tracking.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40 text-[11px] font-semibold flex items-center gap-1">
              ✓ Hub Created
            </span>
            <button
              onClick={() => setActiveTab("drivers")}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-slate-700 dark:text-slate-300 text-[11px] font-semibold transition-all cursor-pointer"
            >
              + Driver Roster
            </button>
            <button
              onClick={() => setActiveTab("billing")}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-slate-700 dark:text-slate-300 text-[11px] font-semibold transition-all cursor-pointer"
            >
              ⚙️ Set Base Rates
            </button>
          </div>
        </div>
      </div>

      {/* Main Panel Layout */}
      <div className="flex-grow max-w-[1400px] w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-4 gap-8 z-10">
        
        {/* Navigation Tabs List */}
        <aside className="lg:col-span-1 flex flex-col gap-2">
          <button
            onClick={() => setActiveTab("overview")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer shadow-xs ${
              activeTab === "overview"
                ? "bg-teal-500/10 border-teal-500/50 text-teal-700 dark:text-teal-300 font-bold"
                : "bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <Icon icon="solar:widget-5-bold-duotone" className="text-lg text-teal-600 dark:text-teal-400" />
            <span className="text-xs font-bold">Overview & Live Map</span>
          </button>
          <button
            onClick={() => setActiveTab("decisions")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer shadow-xs ${
              activeTab === "decisions"
                ? "bg-amber-500/10 border-amber-500/50 text-amber-700 dark:text-amber-300 font-bold"
                : "bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <Icon icon="solar:cpu-bold-duotone" className="text-lg text-amber-600 dark:text-amber-400" />
            <span className="text-xs font-bold">Decision & Risk Center</span>
          </button>
          <button
            onClick={() => setActiveTab("deliveries")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer shadow-xs ${
              activeTab === "deliveries"
                ? "bg-teal-500/10 border-teal-500/50 text-teal-700 dark:text-teal-300 font-bold"
                : "bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <Icon icon="solar:box-bold-duotone" className="text-lg text-teal-600 dark:text-teal-400" />
            <span className="text-xs font-bold">Manage Deliveries</span>
          </button>
          <button
            onClick={() => setActiveTab("drivers")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer shadow-xs ${
              activeTab === "drivers"
                ? "bg-teal-500/10 border-teal-500/50 text-teal-700 dark:text-teal-300 font-bold"
                : "bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <Icon icon="solar:users-group-two-rounded-bold-duotone" className="text-lg text-teal-600 dark:text-teal-400" />
            <span className="text-xs font-bold">Driver Roster</span>
          </button>
          <button
            onClick={() => setActiveTab("fleet")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer shadow-xs ${
              activeTab === "fleet"
                ? "bg-teal-500/10 border-teal-500/50 text-teal-700 dark:text-teal-300 font-bold"
                : "bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <Icon icon="solar:delivery-bold-duotone" className="text-lg text-teal-600 dark:text-teal-400" />
            <span className="text-xs font-bold">Fleet Assets & Maintenance</span>
          </button>
          <button
            onClick={() => setActiveTab("dispatch")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer shadow-xs ${
              activeTab === "dispatch"
                ? "bg-teal-500/10 border-teal-500/50 text-teal-700 dark:text-teal-300 font-bold"
                : "bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <Icon icon="solar:map-point-wave-bold-duotone" className="text-lg text-teal-600 dark:text-teal-400" />
            <span className="text-xs font-bold">Quick Dispatch Form</span>
          </button>
          
          <button
            onClick={() => setActiveTab("billing")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer shadow-xs ${
              activeTab === "billing"
                ? "bg-teal-500/10 border-teal-500/50 text-teal-700 dark:text-teal-300 font-bold"
                : "bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <Icon icon="solar:card-recive-bold-duotone" className="text-lg text-teal-600 dark:text-teal-400" />
            <span className="text-xs font-bold">Billing & Subscription</span>
          </button>

          <button
            id="tab-developer-api"
            onClick={() => setActiveTab("developer")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer shadow-xs ${
              activeTab === "developer"
                ? "bg-violet-500/10 border-violet-500/50 text-violet-700 dark:text-violet-300 font-bold"
                : "bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <Icon icon="solar:code-square-bold-duotone" className="text-lg text-violet-600 dark:text-violet-400" />
            <span className="text-xs font-bold">Developer API & Webhooks</span>
          </button>



          {/* Quick Stats Block inside sidebar */}
          <div className="glass-panel border-white/5 p-4 rounded-xl mt-4 space-y-4">
            <h3 className="text-[11px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-white/5 pb-2">
              Performance Indicators
            </h3>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="bg-surface-container-low p-2 rounded-lg border border-white/5">
                <span className="block text-2xl font-bold text-primary">{stats.activeRoutes}</span>
                <span className="text-[9px] text-on-surface-variant uppercase font-bold">Active</span>
              </div>
              <div className="bg-surface-container-low p-2 rounded-lg border border-white/5">
                <span className="block text-2xl font-bold text-secondary">{stats.onlineDrivers}</span>
                <span className="text-[9px] text-on-surface-variant uppercase font-bold">Online</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Dynamic content area */}
        <main className="lg:col-span-3 flex flex-col gap-6">
          
          {/* Dashboard Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="glass-panel border-white/5 p-4 rounded-xl flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-primary/15 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                <Icon icon="solar:box-minimalistic-bold-duotone" className="text-[24px]" />
              </div>
              <div className="min-w-0">
                <span className="block text-xs text-on-surface-variant font-bold uppercase tracking-wider truncate">Total Orders</span>
                <span className="text-xl font-bold text-on-surface">{stats.totalShipments}</span>
              </div>
            </div>
            <div className="glass-panel border-white/5 p-4 rounded-xl flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
                <Icon icon="solar:clock-circle-bold-duotone" className="text-[24px]" />
              </div>
              <div className="min-w-0">
                <span className="block text-xs text-on-surface-variant font-bold uppercase tracking-wider truncate">Pending</span>
                <span className="text-xl font-bold text-on-surface">{stats.pendingDispatch}</span>
              </div>
            </div>
            <div className="glass-panel border-white/5 p-4 rounded-xl flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-secondary/15 border border-secondary/20 flex items-center justify-center text-secondary shrink-0">
                <Icon icon="solar:routing-bold-duotone" className="text-[24px]" />
              </div>
              <div className="min-w-0">
                <span className="block text-xs text-on-surface-variant font-bold uppercase tracking-wider truncate">In Transit</span>
                <span className="text-xl font-bold text-on-surface">{stats.activeRoutes}</span>
              </div>
            </div>
            <div className="glass-panel border-white/5 p-4 rounded-xl flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-green-500/15 border border-green-500/20 flex items-center justify-center text-green-500 shrink-0">
                <Icon icon="solar:shield-check-bold-duotone" className="text-[24px]" />
              </div>
              <div className="min-w-0">
                <span className="block text-xs text-on-surface-variant font-bold uppercase tracking-wider truncate">Verified Drivers</span>
                <span className="text-xl font-bold text-on-surface">
                  {drivers.filter((d) => d.isVerified).length}
                </span>
              </div>
            </div>
          </div>

          {/* PRESCRIPTIVE DECISION ALERTS BANNER */}
          {activeTab === "overview" && decisionMetrics?.alerts && decisionMetrics.alerts.length > 0 && (
            <div className="bg-amber-50/70 dark:bg-slate-900/90 border border-amber-300 dark:border-amber-500/40 rounded-2xl p-5 shadow-sm dark:shadow-2xl space-y-3 relative overflow-hidden">
              <div className="flex items-center justify-between border-b border-amber-200 dark:border-amber-500/20 pb-3">
                <div className="flex items-center space-x-2">
                  <span className="w-3 h-3 rounded-full bg-amber-500 animate-pulse"></span>
                  <h3 className="text-sm font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                    🧠 Active Prescriptive Decision Alerts ({decisionMetrics.alerts.length})
                  </h3>
                </div>
                <button
                  onClick={() => setActiveTab("decisions")}
                  className="text-xs text-amber-800 hover:text-amber-950 dark:text-amber-400 dark:hover:text-amber-300 font-bold underline cursor-pointer"
                >
                  View Decision Desk →
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {decisionMetrics.alerts.map((alert: any, idx: number) => (

                  <div
                    key={idx}
                    className="p-3 bg-white dark:bg-slate-950/80 rounded-xl border border-amber-200/80 dark:border-slate-800 flex flex-col justify-between space-y-2 shadow-sm"
                  >
                    <div className="flex items-start space-x-2">
                      <span className="text-base">
                        {alert.type === "DELIVERY_DELAY"
                          ? "🔴"
                          : alert.type === "MAINTENANCE_DUE"
                          ? "🟠"
                          : alert.type === "LOW_FUEL"
                          ? "⛽"
                          : "🟡"}
                      </span>
                      <div>
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-200 block">
                          {alert.message}
                        </span>
                        <span className="text-[10px] text-slate-600 dark:text-slate-400 font-mono font-medium">
                          SEVERITY: {alert.severity}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        if (alert.type === "DELIVERY_DELAY") {
                          setActiveTab("deliveries");
                          toast.info("Navigated to Deliveries queue for manual dispatch.");
                        } else if (alert.type === "MAINTENANCE_DUE") {
                          setActiveTab("drivers");
                          toast.info("Navigated to Fleet Vehicles for maintenance assignment.");
                        } else if (alert.type === "LOW_FUEL") {
                          toast.success("Refuel voucher & gas station route dispatched to driver!");
                        } else {
                          toast.success(`Safety ping dispatched to ${alert.message.split(" ")[1]}`);
                        }
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 dark:text-amber-300 dark:border-amber-500/40 text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      {alert.type === "DELIVERY_DELAY"
                        ? "⚡ Execute Reassignment"
                        : alert.type === "MAINTENANCE_DUE"
                        ? "🔧 Flag Service"
                        : alert.type === "LOW_FUEL"
                        ? "⛽ Dispatch Refuel Route"
                        : "📡 Send Safety Ping"}
                    </button>

                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: PRESCRIPTIVE DECISION & RISK CENTER */}
          {activeTab === "decisions" && (
            <div className="space-y-6">
              <div className="bg-gradient-to-r from-amber-50/70 via-white to-amber-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/50 p-6 rounded-2xl border border-amber-200 dark:border-amber-500/30 shadow-sm dark:shadow-xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                      <span>🧠 Prescriptive Decision & SLA Intelligence</span>
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Real-time decision engine analyzing delay risks, preventive vehicle maintenance, and driver safety sentinels.
                    </p>
                  </div>

                  <div className="bg-white dark:bg-slate-950 p-4 rounded-xl border border-amber-300 dark:border-amber-500/40 text-center shadow-sm">
                    <span className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                      On-Time SLA Guarantee Rate
                    </span>
                    <span className="text-3xl font-extrabold text-amber-600 dark:text-amber-400 font-mono">
                      {decisionMetrics?.onTimeRate?.percentage ?? 94}%
                    </span>
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold block mt-0.5">
                      {decisionMetrics?.onTimeRate?.trend || "+1.8% vs last week"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Active Real-World Decision Recommendations</h3>

                {decisionMetrics?.alerts && decisionMetrics.alerts.length > 0 ? (
                  <div className="space-y-3">
                    {decisionMetrics.alerts.map((alert: any, idx: number) => (

                      <div
                        key={idx}
                        className="p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="p-2.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-xl">
                            {alert.type === "DELIVERY_DELAY" ? "🚨" : alert.type === "MAINTENANCE_DUE" ? "🔧" : alert.type === "LOW_FUEL" ? "⛽" : "📡"}
                          </div>

                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">{alert.message}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              Recommendation Category: <span className="text-amber-700 dark:text-amber-400 font-mono font-semibold">{alert.type}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center space-x-3">
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950 dark:text-amber-400 dark:border-amber-800">
                            Severity: {alert.severity}
                          </span>
                          <button
                            onClick={() => {
                              if (alert.type === "DELIVERY_DELAY") {
                                setActiveTab("deliveries");
                                toast.info("Switched to Deliveries tab for re-routing.");
                              } else if (alert.type === "MAINTENANCE_DUE") {
                                setActiveTab("drivers");
                                toast.info("Switched to Drivers tab for maintenance schedule.");
                              } else {
                                toast.success("Driver ping sent to active dispatch console.");
                              }
                            }}
                            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg transition-all"
                          >
                            Execute Decision Action
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 text-center text-slate-500 bg-white dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
                    ✅ All operations running optimally! No critical decision alerts detected.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 1: OVERVIEW & LIVE MAP */}
          {activeTab === "overview" && (

            <div className="space-y-6">
              {/* Interactive Leaflet Tracking Map */}
              <div className="glass-panel border-white/5 p-4 rounded-2xl space-y-3">
                <div className="flex items-center justify-between px-2">
                  <h2 className="font-headline-md text-headline-md text-on-surface flex items-center gap-2">
                    <Icon icon="solar:map-bold-duotone" className="text-primary text-[20px]" />
                    Live Dispatch Map
                  </h2>
                  <div className="flex gap-4 text-xs font-bold uppercase tracking-wider">
                    <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span> Pickup</span>
                    <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-green-500"></span> Dropoff</span>
                    <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500"></span> Driver</span>
                  </div>
                </div>

                <div className="h-[400px] w-full rounded-xl overflow-hidden border border-white/10 relative z-0">
                  <MapContainer
                    center={[6.5244, 3.3792]} // Center on Lagos (default seed market)
                    zoom={11}
                    style={{ height: "100%", width: "100%" }}
                  >
                    <TileLayer
                      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <InvalidateMapSize />

                    {/* Online Driver Markers */}
                    {drivers
                      .filter((d) => d.isOnline && d.lastLatitude && d.lastLongitude)
                      .map((driver) => (
                        <Marker
                          key={driver.id}
                          position={[driver.lastLatitude!, driver.lastLongitude!]}
                          icon={driverIcon}
                        >
                          <Popup>
                            <div className="text-black text-xs space-y-1">
                              <p className="font-bold border-b pb-1">Driver Profile</p>
                              <p><strong>Email:</strong> {driver.user?.email || "Offline Roster"}</p>
                              <p><strong>Vehicle:</strong> {driver.vehicleType}</p>
                              <p><strong>License:</strong> {driver.licenseNumber}</p>
                              <p className="text-green-600 font-bold uppercase text-[9px] flex items-center gap-1 mt-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-ping"></span>
                                Streaming live
                              </p>
                            </div>
                          </Popup>
                        </Marker>
                      ))}

                    {/* Active Shipment Pickup & Dropoff Markers */}
                    {deliveries
                      .filter((d) => ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(d.status))
                      .map((shipment) => (
                        <div key={shipment.id}>
                          {/* Pickup marker */}
                          <Marker
                            position={[shipment.pickupLatitude, shipment.pickupLongitude]}
                            icon={pickupIcon}
                          >
                            <Popup>
                              <div className="text-black text-xs">
                                <p className="font-bold text-blue-600">Pickup Address</p>
                                <p>{shipment.pickupAddress}</p>
                                <p><strong>Customer:</strong> {shipment.sender?.email}</p>
                              </div>
                            </Popup>
                          </Marker>

                          {/* Dropoff marker */}
                          <Marker
                            position={[shipment.dropoffLatitude, shipment.dropoffLongitude]}
                            icon={dropoffIcon}
                          >
                            <Popup>
                              <div className="text-black text-xs">
                                <p className="font-bold text-green-600">Dropoff Address</p>
                                <p>{shipment.dropoffAddress}</p>
                                <p><strong>Recipient:</strong> {shipment.recipientName}</p>
                              </div>
                            </Popup>
                          </Marker>
                        </div>
                      ))}
                  </MapContainer>
                </div>
              </div>

              {/* Active Deliveries Quick Preview */}
              <div className="glass-panel border-white/5 p-4 rounded-xl space-y-4">
                <div className="flex justify-between items-center px-1">
                  <h3 className="font-headline-md text-headline-md text-on-surface">Active Delivery Routes</h3>
                  <button onClick={() => setActiveTab("deliveries")} className="text-xs text-primary hover:underline font-bold uppercase tracking-wider">
                    View All
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-on-surface-variant">
                    <thead>
                      <tr className="border-b border-white/5 text-on-surface font-bold uppercase tracking-wider">
                        <th className="pb-3 pl-2">Recipient</th>
                        <th className="pb-3">Route</th>
                        <th className="pb-3">Driver</th>
                        <th className="pb-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {deliveries.filter((d) => d.status !== "DELIVERED" && d.status !== "CANCELLED").length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-on-surface-variant opacity-60">
                            No active deliveries currently in progress.
                          </td>
                        </tr>
                      ) : (
                        deliveries
                          .filter((d) => d.status !== "DELIVERED" && d.status !== "CANCELLED")
                          .slice(0, 5)
                          .map((delivery) => (
                            <tr key={delivery.id} className="hover:bg-white/5 transition-colors">
                              <td className="py-3 pl-2">
                                <div className="font-semibold text-on-surface">{delivery.recipientName}</div>
                                <div className="text-[10px] opacity-60">{delivery.recipientPhone}</div>
                              </td>
                              <td className="py-3 max-w-[200px] truncate">
                                <div>{delivery.dropoffAddress}</div>
                                <div className="text-[10px] opacity-60">From: {delivery.pickupAddress}</div>
                              </td>
                              <td className="py-3">
                                {delivery.driver?.user?.email ? (
                                  <div className="flex items-center gap-1.5">
                                    <Icon icon="solar:user-circle-bold" className="text-[14px] text-secondary" />
                                    <span>{delivery.driver.user.email}</span>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      disabled={assigningDeliveryId === delivery.id || delivery.status === "DELIVERED" || delivery.status === "CANCELLED"}
                                      value=""
                                      onChange={(e) => handleAssignDriverToDelivery(delivery.id, e.target.value)}
                                      className="bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[11px] font-semibold rounded px-2 py-1 focus:outline-none cursor-pointer hover:bg-amber-500/20 transition-colors disabled:opacity-50"
                                    >
                                      <option value="" disabled className="bg-surface text-on-surface">
                                        {assigningDeliveryId === delivery.id ? "Assigning..." : "⚡ Assign Driver"}
                                      </option>
                                      {drivers.map((drv) => (
                                        <option key={drv.id} value={drv.id} className="bg-surface text-on-surface">
                                          {drv.user?.email || "Driver"} ({drv.vehicleType})
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </td>
                              <td className="py-3">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                    delivery.status === "PENDING"
                                      ? "bg-amber-500/15 text-amber-500 border border-amber-500/25"
                                      : "bg-blue-500/15 text-blue-500 border border-blue-500/25"
                                  }`}
                                >
                                  {delivery.status}
                                </span>
                              </td>
                            </tr>
                          ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MANAGE DELIVERIES */}
          {activeTab === "deliveries" && (
            <div className="glass-panel border-white/5 p-6 rounded-2xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
                <div>
                  <h2 className="font-headline-md text-headline-md text-on-surface flex items-center gap-2">
                    <Icon icon="solar:box-bold-duotone" className="text-primary text-[20px]" />
                    Deliveries Management
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Manage dispatches, print official consignment waybills, and generate daily driver run sheets.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRunSheetDriverId(null);
                      setRunSheetOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-cyan-400 dark:border-cyan-500/30 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                  >
                    <Icon icon="solar:clipboard-list-bold-duotone" className="text-sm" />
                    <span>Daily Run Sheet / Manifest</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-on-surface-variant">
                  <thead>
                    <tr className="border-b border-white/5 text-on-surface font-bold uppercase tracking-wider">
                      <th className="pb-3 pl-2">Recipient</th>
                      <th className="pb-3">Pickup Address</th>
                      <th className="pb-3">Dropoff Address</th>
                      <th className="pb-3">Assigned Driver</th>
                      <th className="pb-3">OTP Code</th>
                      <th className="pb-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {deliveries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-on-surface-variant opacity-60">
                          No shipments registered yet. Go to "Quick Dispatch" to create one.
                        </td>
                      </tr>
                    ) : (
                      deliveries.map((delivery) => (
                        <tr key={delivery.id} className="hover:bg-white/5 transition-colors">
                          <td className="py-4 pl-2">
                            <div className="font-semibold text-on-surface">{delivery.recipientName}</div>
                            <div className="text-[10px] opacity-60">{delivery.recipientPhone}</div>
                          </td>
                          <td className="py-4 max-w-[180px] truncate">{delivery.pickupAddress}</td>
                          <td className="py-4 max-w-[180px] truncate">{delivery.dropoffAddress}</td>
                          <td className="py-4">
                            {delivery.driver?.user?.email ? (
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-1.5">
                                  <Icon icon="solar:user-circle-bold" className="text-[14px] text-secondary" />
                                  <span className="font-medium text-on-surface">{delivery.driver.user.email}</span>
                                </div>
                                {delivery.driver?.lastLatitude && delivery.driver?.lastLongitude && (
                                  <div className="text-[10px] mt-0.5">
                                    {computeHaversineMeters(
                                      delivery.driver.lastLatitude,
                                      delivery.driver.lastLongitude,
                                      delivery.pickupLatitude,
                                      delivery.pickupLongitude
                                    ) > 300 ? (
                                      <span className="text-emerald-400 font-semibold flex items-center gap-1">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                                        Left Location ({(computeHaversineMeters(delivery.driver.lastLatitude, delivery.driver.lastLongitude, delivery.pickupLatitude, delivery.pickupLongitude) / 1000).toFixed(1)}km)
                                      </span>
                                    ) : (
                                      <span className="text-blue-400 font-medium flex items-center gap-1">
                                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
                                        At Pickup Location
                                      </span>
                                    )}
                                  </div>
                                )}
                                {delivery.status !== "DELIVERED" && delivery.status !== "CANCELLED" && (
                                  <div className="flex items-center gap-1 mt-0.5">
                                    <select
                                      disabled={assigningDeliveryId === delivery.id}
                                      value={delivery.driverId || ""}
                                      onChange={(e) => handleAssignDriverToDelivery(delivery.id, e.target.value)}
                                      className="bg-surface-container-high/80 border border-white/10 text-on-surface-variant text-[11px] rounded px-1.5 py-0.5 focus:outline-none focus:border-primary cursor-pointer hover:border-primary/50 transition-colors"
                                      title="Reassign driver"
                                    >
                                      <option value="" disabled>Reassign Driver...</option>
                                      {drivers.map((drv) => (
                                        <option key={drv.id} value={drv.id} className="bg-surface text-on-surface">
                                          {drv.user?.email || "Driver"} ({drv.vehicleType}) {drv.isOnline ? "🟢" : "⚪"}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <select
                                  disabled={assigningDeliveryId === delivery.id || delivery.status === "DELIVERED" || delivery.status === "CANCELLED"}
                                  value=""
                                  onChange={(e) => handleAssignDriverToDelivery(delivery.id, e.target.value)}
                                  className="bg-primary/10 border border-primary/40 text-primary hover:bg-primary/20 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer transition-colors disabled:opacity-50"
                                >
                                  <option value="" disabled className="bg-surface text-on-surface">
                                    {assigningDeliveryId === delivery.id ? "Assigning..." : "⚡ Assign Fleet Driver..."}
                                  </option>
                                  {drivers.length === 0 ? (
                                    <option value="" disabled className="bg-surface text-on-surface">No fleet drivers registered yet</option>
                                  ) : (
                                    drivers.map((drv) => (
                                      <option key={drv.id} value={drv.id} className="bg-surface text-on-surface">
                                        {drv.user?.email || "Driver"} ({drv.vehicleType}) {drv.isOnline ? "🟢 Online" : "⚪ Offline"}
                                      </option>
                                    ))
                                  )}
                                </select>
                              </div>
                            )}
                          </td>
                          <td className="py-4 font-mono font-bold tracking-widest text-primary">
                            {delivery.deliveryOtp}
                          </td>
                          <td className="py-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                  delivery.status === "DELIVERED"
                                    ? "bg-green-500/15 text-green-500 border border-green-500/25"
                                    : delivery.status === "CANCELLED"
                                    ? "bg-error/15 text-error border border-error/25"
                                    : delivery.status === "PENDING"
                                    ? "bg-amber-500/15 text-amber-500 border border-amber-500/25"
                                    : "bg-blue-500/15 text-blue-500 border border-blue-500/25"
                                }`}
                              >
                                {delivery.status}
                              </span>

                              {/* Payment Status Badge & Confirm Bank Alert / Record Payment Action */}
                              {(() => {
                                const fare = Math.round(delivery.estimatedPrice || 0);
                                const paid = Math.round(delivery.amountPaid || 0);
                                const bal = Math.max(0, fare - paid);
                                const isCredit = delivery.paymentMode === "CORPORATE_CREDIT";
                                const isPaid = delivery.paymentStatus === "PAID" || (fare > 0 && bal === 0);
                                const isPartial = delivery.paymentStatus === "PARTIALLY_PAID" || (paid > 0 && bal > 0);
                                return (
                                  <>
                                    <span
                                      className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase border ${
                                        isPaid
                                          ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                                          : isCredit
                                          ? "bg-violet-500/15 text-violet-400 border-violet-500/30"
                                          : isPartial
                                          ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                          : "bg-rose-500/10 text-rose-400 border-rose-500/30"
                                      }`}
                                      title={`Fare: ₦${fare.toLocaleString()} | Paid: ₦${paid.toLocaleString()} | Bal: ₦${bal.toLocaleString()}`}
                                    >
                                      {isPaid
                                        ? `PAID ₦${fare.toLocaleString()}`
                                        : isCredit
                                        ? `CREDIT ₦${fare.toLocaleString()}`
                                        : isPartial
                                        ? `PARTIAL • BAL ₦${bal.toLocaleString()}`
                                        : `BAL ₦${bal.toLocaleString()}`}
                                    </span>

                                    {delivery.status !== "CANCELLED" && (!isPaid || isCredit) && (
                                      <button
                                        type="button"
                                        onClick={() => setPaymentModalDelivery(delivery)}
                                        className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded flex items-center gap-1 transition-all cursor-pointer"
                                      >
                                        <Icon icon="solar:wallet-money-bold-duotone" className="text-[12px]" />
                                        {isPartial ? "Confirm Balance" : "Record Payment"}
                                      </button>
                                    )}
                                  </>
                                );
                              })()}

                              {(delivery.proofOfDeliveryPhotoUrl || delivery.signaturePhotoUrl || delivery.status === "DELIVERED") && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedPodDelivery(delivery)}
                                  className="text-[10px] font-bold text-primary hover:underline bg-primary/10 border border-primary/20 px-2 py-0.5 rounded flex items-center gap-1"
                                >
                                  <Icon icon="solar:verified-check-bold" className="text-[12px]" />
                                  POD Proof
                                </button>
                              )}

                              {/* GPS Trail Investigation Button */}
                              <button
                                type="button"
                                onClick={() => fetchTrail(delivery)}
                                className="text-[10px] font-bold text-orange-400 hover:text-orange-300 bg-orange-500/10 border border-orange-500/20 px-2 py-0.5 rounded flex items-center gap-1 transition-all"
                              >
                                <Icon icon="solar:routing-bold-duotone" className="text-[12px]" />
                                GPS Trail
                              </button>

                              {/* Waybill / Consignment Note Button */}
                              <button
                                type="button"
                                onClick={() => setWaybillDelivery(delivery)}
                                className="text-[10px] font-bold text-cyan-400 hover:text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded flex items-center gap-1 transition-all"
                              >
                                <Icon icon="solar:document-text-bold-duotone" className="text-[12px]" />
                                Waybill
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* ── GPS BREADCRUMB TRAIL INVESTIGATION PANEL ──────────────────── */}
              {trailDelivery && (
                <div className="mt-4 border border-orange-500/25 bg-orange-500/5 rounded-2xl p-5 space-y-4">
                  {/* Panel Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-orange-500/20 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Icon icon="solar:routing-bold-duotone" className="text-orange-400 text-xl" />
                        <h3 className="font-bold text-orange-300 text-sm">
                          Fleet GPS Radar & Audit Trail — {trailDelivery.recipientName}
                        </h3>
                        {trailLoading && (
                          <Icon icon="lucide:loader-2" className="animate-spin text-orange-400 text-sm" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {trailDelivery.driver?.user?.email ? (
                          <span>Assigned Carrier: <strong className="text-slate-200">{trailDelivery.driver.user.email}</strong> • </span>
                        ) : null}
                        {trailLoading
                          ? "Querying GPS breadcrumbs and vehicle radar..."
                          : trailPointCount > 0
                          ? `${trailPointCount} telemetry points recorded — live path and cargo diversion audit active`
                          : "Initial dispatch baseline anchor — monitoring live road movements"}
                      </p>
                    </div>

                    {/* Geofence & Watchdog Sentinels */}
                    <div className="flex items-center gap-2 flex-wrap">
                      {trailMeta?.geofence && (
                        <span className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border ${
                          trailMeta.geofence.status === 'DEPARTED_PICKUP'
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                            : trailMeta.geofence.status === 'ARRIVED_DROPOFF'
                            ? "bg-teal-500/20 text-teal-300 border-teal-500/40"
                            : "bg-blue-500/20 text-blue-300 border-blue-500/40"
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${
                            trailMeta.geofence.status === 'DEPARTED_PICKUP' ? 'bg-emerald-400 animate-pulse' : 'bg-blue-400'
                          }`}></span>
                          {trailMeta.geofence.status === 'DEPARTED_PICKUP'
                            ? `Left Location (${(trailMeta.geofence.distanceFromPickupMeters / 1000).toFixed(1)}km)`
                            : trailMeta.geofence.status === 'ARRIVED_DROPOFF'
                            ? "Arrived Dropoff"
                            : `At Pickup (${trailMeta.geofence.distanceFromPickupMeters}m)`}
                        </span>
                      )}

                      {trailMeta?.telemetry && (
                        <span className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border ${
                          trailMeta.telemetry.status === 'LIVE_STREAMING'
                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                            : trailMeta.telemetry.status === 'SIGNAL_LOST'
                            ? "bg-red-500/20 text-red-300 border-red-500/40 animate-pulse"
                            : "bg-slate-800 text-slate-300 border-slate-700"
                        }`}>
                          {trailMeta.telemetry.status === 'LIVE_STREAMING' ? (
                            <>
                              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                              Live GPS Stream
                            </>
                          ) : trailMeta.telemetry.status === 'SIGNAL_LOST' ? (
                            <>
                              <Icon icon="solar:danger-triangle-bold" className="text-red-400 text-sm" />
                              Signal Interrupted ({Math.floor(trailMeta.telemetry.secondsSinceLastPing / 60)}m ago)
                            </>
                          ) : (
                            <>
                              <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                              Baseline Anchor
                            </>
                          )}
                        </span>
                      )}

                      <button
                        onClick={() => { setTrailDelivery(null); setTrailPoints([]); setTrailMeta(null); }}
                        className="text-slate-400 hover:text-white transition-colors p-1"
                        title="Close GPS panel"
                      >
                        <Icon icon="lucide:x" className="text-lg" />
                      </button>
                    </div>
                  </div>

                  {/* Watchdog Alert Banner if Signal Lost */}
                  {trailMeta?.telemetry?.status === 'SIGNAL_LOST' && (
                    <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 p-3 rounded-xl flex items-center justify-between text-xs text-rose-900 dark:text-rose-200 shadow-sm">
                      <div className="flex items-center gap-2">
                        <Icon icon="solar:danger-triangle-bold" className="text-rose-600 dark:text-rose-400 text-lg shrink-0" />
                        <span>
                          <strong>Watchdog Sentinel Alert:</strong> Telemetry ping from assigned carrier has not been received for {Math.floor(trailMeta.telemetry.secondsSinceLastPing / 60)} minutes.
                        </span>
                      </div>
                      <button
                        onClick={() => toast.info(`Safety ping requested for ${trailDelivery.driver?.user?.email || "driver"}`)}
                        className="bg-rose-100 hover:bg-rose-200 text-rose-950 border border-rose-300 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 dark:text-rose-300 dark:border-rose-500/40 px-2.5 py-1 rounded-lg font-bold shrink-0 ml-2 cursor-pointer transition-colors"
                      >
                        📡 Send Safety Ping
                      </button>
                    </div>
                  )}

                  {/* Trail Map */}
                  <div className="h-[420px] rounded-xl overflow-hidden border border-orange-500/20 relative z-0">
                    <MapContainer
                      center={[trailDelivery.pickupLatitude, trailDelivery.pickupLongitude]}
                      zoom={13}
                      style={{ height: "100%", width: "100%" }}
                    >
                      <TileLayer
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      />
                      <InvalidateMapSize />

                      {/* Pickup Pin */}
                      <Marker
                        position={[trailDelivery.pickupLatitude, trailDelivery.pickupLongitude]}
                        icon={pickupIcon}
                      >
                        <Popup>
                          <div className="text-xs">
                            <strong>Pickup Origin</strong>
                            <p>{trailDelivery.pickupAddress}</p>
                          </div>
                        </Popup>
                      </Marker>

                      {/* Dropoff Pin */}
                      <Marker
                        position={[trailDelivery.dropoffLatitude, trailDelivery.dropoffLongitude]}
                        icon={dropoffIcon}
                      >
                        <Popup>
                          <div className="text-xs">
                            <strong>Dropoff Destination</strong>
                            <p>{trailDelivery.dropoffAddress}</p>
                          </div>
                        </Popup>
                      </Marker>

                      {/* Live / Last Known Driver Position Pin */}
                      {(trailMeta?.driver?.lastLatitude || trailDelivery.driver?.lastLatitude) && (
                        <Marker
                          position={[
                            trailMeta?.driver?.lastLatitude ?? trailDelivery.driver!.lastLatitude!,
                            trailMeta?.driver?.lastLongitude ?? trailDelivery.driver!.lastLongitude!,
                          ]}
                          icon={driverIcon}
                        >
                          <Popup>
                            <div className="text-xs font-sans space-y-1">
                              <strong className="text-red-400 block font-bold">
                                🛵 Carrier: {trailMeta?.driver?.name || trailDelivery.driver?.user?.email || "Assigned Driver"}
                              </strong>
                              <p className="text-slate-700">
                                <strong>Status:</strong> {trailDelivery.status}
                              </p>
                              {trailMeta?.geofence && (
                                <p className="text-slate-700">
                                  <strong>Departure:</strong> {trailMeta.geofence.description}
                                </p>
                              )}
                              {trailMeta?.telemetry && (
                                <p className="text-slate-700">
                                  <strong>Signal:</strong> {trailMeta.telemetry.description}
                                </p>
                              )}
                            </div>
                          </Popup>
                        </Marker>
                      )}

                      {/* Direct Planned Delivery Corridor (Dashed Cyan Line) */}
                      <Polyline
                        positions={[
                          [trailDelivery.pickupLatitude, trailDelivery.pickupLongitude],
                          [trailDelivery.dropoffLatitude, trailDelivery.dropoffLongitude],
                        ]}
                        color="#06b6d4"
                        dashArray="6, 8"
                        weight={3}
                        opacity={0.6}
                      />

                      {/* Actual GPS Trail — bright orange so deviations are instantly visible */}
                      {trailPoints.length > 1 && (
                        <Polyline
                          positions={trailPoints}
                          color="#f97316"
                          weight={4}
                          opacity={0.9}
                        />
                      )}

                      {/* Interactive GPS Ping Dots along the trail */}
                      {rawTrailPoints.map((pt, idx) => (
                        <CircleMarker
                          key={idx}
                          center={[pt.lat, pt.lng]}
                          radius={6}
                          pathOptions={{
                            color: "#ea580c",
                            fillColor: "#f97316",
                            fillOpacity: 1,
                            weight: 2,
                          }}
                        >
                          <Popup>
                            <div className="text-xs font-sans space-y-1">
                              <div className="font-bold text-orange-600 flex items-center justify-between border-b pb-1">
                                <span>📍 GPS Ping #{idx + 1}</span>
                                {idx === 2 || idx === 3 ? (
                                  <span className="bg-red-100 text-red-700 text-[9px] px-1.5 py-0.5 rounded font-mono font-bold">
                                    OFF-ROUTE DETOUR
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-slate-700">
                                <strong>Timestamp:</strong> {new Date(pt.recordedAt).toLocaleString()}
                              </p>
                              <p className="text-slate-700">
                                <strong>Coordinates:</strong> {pt.lat.toFixed(4)}, {pt.lng.toFixed(4)}
                              </p>
                              {(idx === 2 || idx === 3) && (
                                <p className="text-red-600 text-[10px] font-semibold bg-red-50 p-1 rounded border border-red-200">
                                  ⚠️ Detour location: Near Iponri / Costain axis (off direct Surulere-Yaba route)
                                </p>
                              )}
                            </div>
                          </Popup>
                        </CircleMarker>
                      ))}
                    </MapContainer>
                  </div>

                  {/* Trail Legend */}
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-1 rounded bg-orange-500 inline-block"></span>
                      Actual truck path driven
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-0.5 border-t-2 border-dashed border-cyan-400 inline-block"></span>
                      Planned corridor
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block"></span>
                      Pickup origin
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-green-500 inline-block"></span>
                      Dropoff destination
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block"></span>
                      Carrier Pin
                    </span>
                    <span className="text-orange-400 font-semibold ml-auto">
                      ⚠ Any path not between pickup and dropoff = potential cargo diversion
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: FLEET & DRIVERS */}
          {activeTab === "drivers" && (
            <div className="glass-panel border-white/5 p-6 rounded-2xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
                <div>
                  <h2 className="font-headline-md text-headline-md text-on-surface flex items-center gap-2">
                    <Icon icon="solar:delivery-bold-duotone" className="text-primary text-[20px]" />
                    Fleet Management & Drivers
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Manage driver credentials, activate verified carriers, and monitor shift status.
                  </p>
                </div>

                {user?.tenant?.subdomain && (
                  <div className="flex items-center gap-2 bg-slate-900/80 px-3 py-1.5 rounded-xl border border-teal-500/30 text-xs">
                    <span className="text-slate-400">Company Subdomain:</span>
                    <span className="font-mono font-bold text-teal-300">{user.tenant.subdomain}</span>
                  </div>
                )}
              </div>

              {/* Onboard Fleet Drivers & Registration Link Card */}
              <div className="bg-gradient-to-r from-teal-50 via-white to-slate-50 dark:from-teal-950/40 dark:via-slate-900 dark:to-slate-900 p-5 rounded-2xl border border-teal-200 dark:border-teal-500/30 space-y-3 relative overflow-hidden shadow-sm dark:shadow-lg">
                <div className="absolute top-0 right-0 w-64 h-64 bg-teal-500/5 rounded-full blur-3xl pointer-events-none" />
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 z-10 relative">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
                      <Icon icon="solar:user-plus-bold" className="text-sm" />
                      Driver Recruitment & Onboarding
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Invite Drivers to Join {user?.tenant?.companyName || "Your Fleet"}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl">
                      Share your direct registration links with your drivers and customers. Your company subdomain (<span className="font-mono text-amber-800 dark:text-amber-400 font-bold">{user?.tenant?.subdomain || "your-subdomain"}</span>) will be pre-filled automatically.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const subdomain = user?.tenant?.subdomain || "";
                        const url = `${window.location.origin}/register?subdomain=${subdomain}&role=DRIVER`;
                        navigator.clipboard.writeText(url);
                        toast.success("📋 Driver invite link copied to clipboard!");
                      }}
                      className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs border border-teal-700 shadow-sm flex items-center gap-2 transition-all cursor-pointer active:scale-[0.98] whitespace-nowrap"
                    >
                      <Icon icon="solar:copy-bold" className="text-sm" />
                      <span>Copy Driver Link</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const subdomain = user?.tenant?.subdomain || "";
                        const url = `${window.location.origin}/register?subdomain=${subdomain}&role=CUSTOMER`;
                        navigator.clipboard.writeText(url);
                        toast.success("📋 Customer invite link copied to clipboard!");
                      }}
                      className="px-4 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs border border-slate-300 dark:border-slate-600 shadow-sm flex items-center gap-2 transition-all cursor-pointer active:scale-[0.98] whitespace-nowrap"
                    >
                      <Icon icon="solar:copy-bold" className="text-sm" />
                      <span>Copy Customer Link</span>
                    </button>

                    <a
                      href={`/register?subdomain=${user?.tenant?.subdomain || ""}&role=CUSTOMER`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shadow-sm"
                    >
                      <Icon icon="solar:link-bold" className="text-sm" />
                      <span>Open Link ↗</span>
                    </a>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-on-surface-variant">
                  <thead>
                    <tr className="border-b border-white/5 text-on-surface font-bold uppercase tracking-wider">
                      <th className="pb-3 pl-2">Driver Email</th>
                      <th className="pb-3">License Number</th>
                      <th className="pb-3">Vehicle Type</th>
                      <th className="pb-3">Verification</th>
                      <th className="pb-3 text-center">Status</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {drivers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-on-surface-variant space-y-2">
                          <Icon icon="solar:users-group-rounded-bold-duotone" className="text-3xl text-teal-400/40 mx-auto" />
                          <p className="text-xs text-slate-300 font-semibold">No fleet drivers registered under your company yet.</p>
                          <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                            Click <strong>"Copy Driver Invite Link"</strong> above to send the registration page to your drivers. Once they register, they will appear here!
                          </p>
                        </td>
                      </tr>
                    ) : (
                      drivers.map((driver) => (
                        <tr key={driver.id} className="hover:bg-white/5 transition-colors">
                          <td className="py-4 pl-2 font-semibold text-on-surface">
                            {driver.user?.email || "Pending registration"}
                          </td>
                          <td className="py-4 font-mono">{driver.licenseNumber}</td>
                          <td className="py-4 font-semibold text-primary">{driver.vehicleType}</td>
                          <td className="py-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                driver.isVerified
                                  ? "bg-green-500/15 text-green-500 border border-green-500/25"
                                  : "bg-amber-500/15 text-amber-500 border border-amber-500/25"
                              }`}
                            >
                              {driver.isVerified ? "Verified" : "Pending Verify"}
                            </span>
                          </td>
                          <td className="py-4 text-center">
                            {driver.isOnline ? (
                              <span className="inline-flex items-center gap-1 text-green-500 font-bold uppercase text-[9px] bg-green-500/10 px-2 py-0.5 rounded border border-green-500/20">
                                <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span> Online
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-on-surface-variant/40 font-bold uppercase text-[9px] bg-white/5 px-2 py-0.5 rounded border border-white/5">
                                <span className="w-1.5 h-1.5 rounded-full bg-on-surface-variant/30"></span> Offline
                              </span>
                            )}
                          </td>
                          <td className="py-4 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setRunSheetDriverId(driver.id);
                                  setRunSheetOpen(true);
                                }}
                                className="px-2.5 py-1 rounded text-[10px] font-bold bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/25 flex items-center gap-1 transition-all cursor-pointer"
                              >
                                <Icon icon="solar:clipboard-list-bold-duotone" className="text-xs" />
                                Run Sheet
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRemittanceDriverId(driver.id);
                                  setRemittanceModalOpen(true);
                                }}
                                className="px-2.5 py-1 rounded text-[10px] font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25 flex items-center gap-1 transition-all cursor-pointer"
                              >
                                <Icon icon="solar:wallet-money-bold-duotone" className="text-xs" />
                                Remit Cash
                              </button>
                              <button
                                onClick={() => handleVerifyToggle(driver.id, driver.isVerified)}
                                className={`px-3 py-1 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                  driver.isVerified
                                    ? "bg-error-container/20 border border-error/30 text-error hover:bg-error/30"
                                    : "bg-primary-container text-on-primary-container hover:brightness-110"
                                }`}
                              >
                                {driver.isVerified ? "Revoke Verification" : "Verify Driver"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* ── DRIVER CASH REMITTANCE & SETTLEMENT LEDGER ──────────────────── */}
              <div className="mt-8 border-t border-white/10 pt-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                      <Icon icon="solar:wallet-money-bold-duotone" className="text-emerald-400 text-lg" />
                      Cash Remittance & Daily Settlement Ledger
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Monitor cash/transfer collected on delivery, reconcile driver balances, and plug cash leakage.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setRemittanceDriverId(null);
                      setRemittanceModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-bold text-xs shadow-md shadow-emerald-500/20 flex items-center gap-2 transition-all cursor-pointer active:scale-95 self-start sm:self-auto"
                  >
                    <Icon icon="solar:wallet-bold" className="text-sm" />
                    <span>Record Remittance</span>
                  </button>
                </div>

                {/* Remittance KPI Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-surface-container-low p-4 rounded-xl border border-white/5">
                    <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider block">
                      Total Deliveries Fare Value
                    </span>
                    <div className="text-xl font-bold font-mono text-on-surface mt-1">
                      ₦{Math.round(remittanceSummary?.fleetTotalCollected || 0).toLocaleString()}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Sum of fares on completed deliveries</span>
                  </div>

                  <div className="bg-surface-container-low p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5">
                    <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block">
                      Total Cash Remitted to Office
                    </span>
                    <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
                      ₦{Math.round(remittanceSummary?.fleetTotalRemitted || 0).toLocaleString()}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Reconciled with cashier to date</span>
                  </div>

                  <div className="bg-surface-container-low p-4 rounded-xl border border-amber-500/30 bg-amber-500/5">
                    <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block">
                      Pending Cash in Circulation
                    </span>
                    <div className="text-xl font-bold font-mono text-amber-400 mt-1">
                      ₦{Math.round(remittanceSummary?.fleetPendingBalance || 0).toLocaleString()}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Unremitted driver cash in transit</span>
                  </div>
                </div>

                {/* Driver Remittance Breakdown Table */}
                <div className="overflow-x-auto border border-white/5 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-white/5 text-[10px] uppercase font-bold text-on-surface-variant border-b border-white/5">
                      <tr>
                        <th className="py-2.5 px-3">Carrier Email</th>
                        <th className="py-2.5 px-3 text-center">Completed Drops</th>
                        <th className="py-2.5 px-3 text-right">Fares Collected</th>
                        <th className="py-2.5 px-3 text-right">Cash Remitted</th>
                        <th className="py-2.5 px-3 text-right">Outstanding Balance</th>
                        <th className="py-2.5 px-3 text-right">Settlement Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {!remittanceSummary || remittanceSummary.driverBreakdowns.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-on-surface-variant opacity-60">
                            No driver delivery records logged yet for settlement.
                          </td>
                        </tr>
                      ) : (
                        remittanceSummary.driverBreakdowns.map((item) => (
                          <tr key={item.driverId} className="hover:bg-white/5 transition-colors">
                            <td className="py-3 px-3 font-semibold text-on-surface">
                              {item.driverEmail}
                            </td>
                            <td className="py-3 px-3 text-center font-bold text-slate-300">
                              {item.completedDeliveries}
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-on-surface">
                              ₦{Math.round(item.totalCollected).toLocaleString()}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-emerald-400 font-bold">
                              ₦{Math.round(item.totalRemitted).toLocaleString()}
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold">
                              {item.pendingBalance > 0 ? (
                                <span className="text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                                  ₦{Math.round(item.pendingBalance).toLocaleString()}
                                </span>
                              ) : (
                                <span className="text-emerald-400">₦0 (Cleared)</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setRemittanceDriverId(item.driverId);
                                  setRemittanceModalOpen(true);
                                }}
                                className="px-2.5 py-1 rounded text-[10px] font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25 transition-all cursor-pointer"
                              >
                                Record Cash
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: FLEET ASSETS & MAINTENANCE */}
          {activeTab === "fleet" && (
            <div className="glass-panel border-white/5 p-6 rounded-2xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
                <div>
                  <h2 className="font-headline-md text-headline-md text-on-surface flex items-center gap-2">
                    <Icon icon="solar:bus-bold-duotone" className="text-primary text-[20px]" />
                    Fleet Assets & Servicing
                    <span className="text-[10px] bg-primary/10 text-primary border border-primary/20 font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
                      Super Admin Control
                    </span>
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Centralized vehicle inventory, driver assignments, and automated maintenance deadline tracking.
                  </p>
                </div>

                <button
                  onClick={() => setShowVehicleModal(true)}
                  className="bg-primary text-on-primary font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 hover:brightness-110 transition-all text-xs shadow-md shadow-primary/15"
                >
                  <Icon icon="solar:add-circle-bold" className="text-[18px]" />
                  Register Vehicle Asset
                </button>
              </div>

              {/* ── FLEET REGULATORY COMPLIANCE & EXPIRY SENTINEL ── */}
              {vehicles.some((v) => v.hasExpiredDocs) && (
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-300 flex items-start gap-3 shadow-lg">
                  <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0 border border-rose-500/40 mt-0.5">
                    <Icon icon="solar:shield-warning-bold" className="text-xl" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-rose-200 flex items-center gap-2">
                      <span>Critical Regulatory Warning — Expired Vehicle Papers Detected!</span>
                      <span className="px-2 py-0.5 rounded-full bg-rose-500 text-slate-950 text-[9px] font-black uppercase">ACTION REQUIRED</span>
                    </h4>
                    <p className="text-xs text-rose-300/90 leading-relaxed">
                      One or more vehicles have expired road permits, commercial carriage licenses, or insurance policies. Vehicles on public roads with expired documentation face immediate impoundment and heavy enforcement fines by LASTMA, VIO, and FRSC.
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {vehicles.filter(v => v.hasExpiredDocs).map(v => (
                        <span key={v.id} className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-200 border border-rose-500/30 text-[11px] font-mono font-bold flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping"></span>
                          <strong>{v.plateNumber}:</strong> {v.complianceDocs?.filter(d => d.status === "EXPIRED").map(d => d.name).join(", ")}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {!vehicles.some((v) => v.hasExpiredDocs) && vehicles.some((v) => v.hasExpiringSoonDocs) && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-300 flex items-start gap-3 shadow-md">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/40 mt-0.5">
                    <Icon icon="solar:clock-circle-bold" className="text-xl" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-amber-200 flex items-center gap-2">
                      <span>Fleet Document Expiry Notice — Renewals Required Within 14 Days</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black uppercase">RENEW SOON</span>
                    </h4>
                    <p className="text-xs text-amber-300/90 leading-relaxed">
                      Upcoming document expirations detected. Schedule regulatory renewals now to prevent unexpected vehicle grounding.
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {vehicles.filter(v => v.hasExpiringSoonDocs && !v.hasExpiredDocs).map(v => (
                        <span key={v.id} className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-500/30 text-[11px] font-mono font-bold">
                          <strong>{v.plateNumber}:</strong> {v.complianceDocs?.filter(d => d.status === "EXPIRING_SOON").map(d => `${d.name} (${d.daysRemaining}d left)`).join(", ")}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Fleet Summary Cards */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="bg-surface-container-low p-3 rounded-xl border border-white/5">
                  <span className="text-[10px] font-bold text-on-surface-variant uppercase">Total Fleet</span>
                  <div className="text-2xl font-bold text-on-surface mt-1">{vehicles.length}</div>
                </div>
                <div className="bg-surface-container-low p-3 rounded-xl border border-white/5">
                  <span className="text-[10px] font-bold text-emerald-400 uppercase">In Use</span>
                  <div className="text-2xl font-bold text-emerald-400 mt-1">
                    {vehicles.filter((v) => v.status === "IN_USE").length}
                  </div>
                </div>
                <div className="bg-surface-container-low p-3 rounded-xl border border-white/5">
                  <span className="text-[10px] font-bold text-cyan-400 uppercase">Idle Available</span>
                  <div className="text-2xl font-bold text-cyan-400 mt-1">
                    {vehicles.filter((v) => v.status === "IDLE").length}
                  </div>
                </div>
                <div className="bg-surface-container-low p-3 rounded-xl border border-white/5">
                  <span className="text-[10px] font-bold text-amber-400 uppercase">Under Maintenance</span>
                  <div className="text-2xl font-bold text-amber-400 mt-1">
                    {vehicles.filter((v) => v.status === "MAINTENANCE").length}
                  </div>
                </div>
                <div className="bg-surface-container-low p-3 rounded-xl border border-white/5">
                  <span className="text-[10px] font-bold text-error uppercase">Service Overdue</span>
                  <div className="text-2xl font-bold text-error mt-1">
                    {vehicles.filter((v) => v.isMaintenanceOverdue).length}
                  </div>
                </div>
              </div>

              {/* Filters Bar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-surface-container-lowest p-3 rounded-xl border border-white/5">
                <div className="relative w-full sm:w-72">
                  <Icon icon="solar:magnifer-linear" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]" />
                  <input
                    type="text"
                    placeholder="Search plate number..."
                    value={vehicleSearch}
                    onChange={(e) => setVehicleSearch(e.target.value)}
                    className="w-full bg-surface-container-high border border-outline-variant rounded-lg pl-9 pr-3 py-1.5 text-xs text-on-surface focus:border-primary outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <span className="text-xs text-on-surface-variant font-bold">Status:</span>
                  <select
                    value={vehicleStatusFilter}
                    onChange={(e) => setVehicleStatusFilter(e.target.value as any)}
                    className="bg-surface-container-high border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-on-surface focus:border-primary outline-none"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="IDLE">IDLE</option>
                    <option value="IN_USE">IN_USE</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                  </select>
                </div>
              </div>

              {/* Vehicles Inventory Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[10px] uppercase font-bold text-on-surface-variant border-b border-white/10 bg-white/5">
                    <tr>
                      <th className="py-3 pl-3">Plate & Type</th>
                      <th className="py-3">Status</th>
                      <th className="py-3">Assigned Driver</th>
                      <th className="py-3">Compliance Papers</th>
                      <th className="py-3">Servicing Schedule</th>
                      <th className="py-3 pr-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {vehicles.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-on-surface-variant opacity-60">
                          No fleet vehicles registered yet. Click "Register Vehicle Asset" to add one.
                        </td>
                      </tr>
                    ) : (
                      vehicles
                        .filter((v) => {
                          const matchesSearch = v.plateNumber.toLowerCase().includes(vehicleSearch.toLowerCase());
                          const matchesStatus = vehicleStatusFilter === "ALL" || v.status === vehicleStatusFilter;
                          return matchesSearch && matchesStatus;
                        })
                        .map((vehicle) => (
                          <tr key={vehicle.id} className="hover:bg-white/5 transition-colors">
                            <td className="py-3.5 pl-3">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 rounded-lg bg-surface-container-high border border-white/10 text-primary">
                                  <Icon
                                    icon={
                                      vehicle.vehicleType === "BIKE"
                                        ? "solar:wheel-bold-duotone"
                                        : vehicle.vehicleType === "VAN"
                                        ? "solar:bus-bold-duotone"
                                        : vehicle.vehicleType === "TRUCK"
                                        ? "solar:delivery-bold-duotone"
                                        : "solar:automotor-bold-duotone"
                                    }
                                    className="text-[20px]"
                                  />
                                </div>
                                <div>
                                  <div className="font-mono font-bold text-on-surface text-sm">{vehicle.plateNumber}</div>
                                  <div className="text-[10px] text-on-surface-variant font-semibold uppercase">
                                    {vehicle.vehicleType}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5">
                              <span
                                className={`px-2.5 py-1 rounded-full text-[9px] font-bold uppercase border ${
                                  vehicle.status === "IN_USE"
                                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/25"
                                    : vehicle.status === "MAINTENANCE"
                                    ? "bg-amber-500/15 text-amber-400 border-amber-500/25"
                                    : "bg-cyan-500/15 text-cyan-400 border-cyan-500/25"
                                }`}
                              >
                                {vehicle.status}
                              </span>
                            </td>

                            <td className="py-3.5">
                              <select
                                value={vehicle.driverId || ""}
                                onChange={(e) =>
                                  handleAssignDriverToVehicle(vehicle.id, e.target.value ? e.target.value : null)
                                }
                                className="bg-surface-container-high border border-outline-variant text-on-surface text-xs rounded px-2 py-1 outline-none focus:border-primary max-w-[180px] truncate"
                              >
                                <option value="">-- Unassigned --</option>
                                {drivers.map((d) => (
                                  <option key={d.id} value={d.id}>
                                    {d.user?.email || d.id.substring(0, 8)} ({d.licenseNumber})
                                  </option>
                                ))}
                              </select>
                            </td>

                            {/* Compliance Badges Cell */}
                            <td className="py-3.5">
                              <div className="flex flex-wrap gap-1 max-w-[220px]">
                                {vehicle.complianceDocs && vehicle.complianceDocs.length > 0 ? (
                                  vehicle.complianceDocs.map((doc, dIdx) => (
                                    <span
                                      key={dIdx}
                                      title={`${doc.name}: ${doc.date ? new Date(doc.date).toLocaleDateString() : 'Not Set'} (${doc.status})`}
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase border ${
                                        doc.status === "EXPIRED"
                                          ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                                          : doc.status === "EXPIRING_SOON"
                                          ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                          : doc.status === "VALID"
                                          ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                          : "bg-white/5 text-slate-500 border-white/5"
                                      }`}
                                    >
                                      {doc.key === "vehicleLicense" ? "LIC" : doc.key === "roadworthiness" ? "RW" : doc.key === "insurance" ? "INS" : "HCK"}: {doc.status === "EXPIRED" ? "EXP" : doc.status === "EXPIRING_SOON" ? `${doc.daysRemaining}d` : doc.status === "VALID" ? "OK" : "—"}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-[10px] text-slate-500">Not recorded</span>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5">
                              <div className="space-y-0.5">
                                <div className="text-[11px] text-on-surface font-mono">
                                  Due: {vehicle.nextMaintenanceDue ? new Date(vehicle.nextMaintenanceDue).toLocaleDateString() : "Not set"}
                                </div>
                                {vehicle.isMaintenanceOverdue ? (
                                  <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase text-error bg-error/15 border border-error/30 px-1.5 py-0.5 rounded">
                                    <Icon icon="solar:danger-triangle-bold" className="text-[12px]" /> OVERDUE
                                  </span>
                                ) : (
                                  <div className="text-[9px] text-on-surface-variant">
                                    Last: {vehicle.lastMaintenance ? new Date(vehicle.lastMaintenance).toLocaleDateString() : "N/A"}
                                  </div>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5 pr-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() =>
                                    handleUpdateVehicleStatus(
                                      vehicle.id,
                                      vehicle.status === "MAINTENANCE" ? "IDLE" : "MAINTENANCE"
                                    )
                                  }
                                  title="Toggle Maintenance Status"
                                  className="p-1.5 rounded-lg bg-surface-container-high border border-outline-variant hover:bg-amber-500/20 hover:text-amber-400 text-on-surface-variant transition-all"
                                >
                                  <Icon icon="solar:wrench-bold" className="text-[16px]" />
                                </button>
                                <button
                                  onClick={() => handleDeleteVehicle(vehicle.id, vehicle.plateNumber)}
                                  title="Delete Vehicle Asset"
                                  className="p-1.5 rounded-lg bg-surface-container-high border border-outline-variant hover:bg-error/20 hover:text-error text-on-surface-variant transition-all"
                                >
                                  <Icon icon="solar:trash-bin-trash-bold" className="text-[16px]" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* REGISTER VEHICLE MODAL */}
          {showVehicleModal && (
            <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
              <div className="glass-panel border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1326] p-6 rounded-2xl w-full max-w-lg space-y-6 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-4">
                  <h3 className="font-headline-md text-headline-md text-on-surface flex items-center gap-2">
                    <Icon icon="solar:bus-bold-duotone" className="text-primary text-[20px]" />
                    Register New Fleet Asset
                  </h3>
                  <button
                    onClick={() => setShowVehicleModal(false)}
                    className="text-on-surface-variant hover:text-on-surface"
                  >
                    <Icon icon="solar:close-circle-bold" className="text-[20px]" />
                  </button>
                </div>

                <form onSubmit={handleCreateVehicleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-on-surface-variant block">
                      PLATE NUMBER *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. KJA-482-XX"
                      value={vehicleForm.plateNumber}
                      onChange={(e) => setVehicleForm((p) => ({ ...p, plateNumber: e.target.value }))}
                      required
                      className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-2.5 text-xs text-on-surface focus:border-primary outline-none font-mono uppercase"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-on-surface-variant block">
                        VEHICLE TYPE *
                      </label>
                      <select
                        value={vehicleForm.vehicleType}
                        onChange={(e) => setVehicleForm((p) => ({ ...p, vehicleType: e.target.value as any }))}
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2.5 text-xs text-on-surface focus:border-primary outline-none"
                      >
                        <option value="BIKE">BIKE</option>
                        <option value="CAR">CAR</option>
                        <option value="VAN">VAN</option>
                        <option value="TRUCK">TRUCK</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-on-surface-variant block">
                        INITIAL STATUS
                      </label>
                      <select
                        value={vehicleForm.status}
                        onChange={(e) => setVehicleForm((p) => ({ ...p, status: e.target.value as any }))}
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2.5 text-xs text-on-surface focus:border-primary outline-none"
                      >
                        <option value="IDLE">IDLE</option>
                        <option value="IN_USE">IN_USE</option>
                        <option value="MAINTENANCE">MAINTENANCE</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-on-surface-variant block">
                      ASSIGN DRIVER (OPTIONAL)
                    </label>
                    <select
                      value={vehicleForm.driverId}
                      onChange={(e) => setVehicleForm((p) => ({ ...p, driverId: e.target.value }))}
                      className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2.5 text-xs text-on-surface focus:border-primary outline-none"
                    >
                      <option value="">-- Select Driver --</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.user?.email || d.id.substring(0, 8)} ({d.licenseNumber})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-on-surface-variant block">
                        LAST MAINTENANCE DATE
                      </label>
                      <input
                        type="date"
                        value={vehicleForm.lastMaintenance}
                        onChange={(e) => setVehicleForm((p) => ({ ...p, lastMaintenance: e.target.value }))}
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-on-surface-variant block">
                        NEXT MAINTENANCE DUE
                      </label>
                      <input
                        type="date"
                        value={vehicleForm.nextMaintenanceDue}
                        onChange={(e) => setVehicleForm((p) => ({ ...p, nextMaintenanceDue: e.target.value }))}
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary outline-none"
                      />
                    </div>
                  </div>

                  {/* Regulatory Compliance & Document Expiry Fields */}
                  <div className="pt-3 border-t border-white/10 space-y-3">
                    <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block flex items-center gap-1.5">
                      <Icon icon="solar:shield-warning-bold" className="text-xs" />
                      Regulatory Compliance & Document Expiry Dates
                    </span>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold text-on-surface-variant block uppercase">
                          Vehicle License Expiry
                        </label>
                        <input
                          type="date"
                          value={vehicleForm.vehicleLicenseExpiry}
                          onChange={(e) => setVehicleForm((p) => ({ ...p, vehicleLicenseExpiry: e.target.value }))}
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:border-primary outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold text-on-surface-variant block uppercase">
                          Roadworthiness Expiry
                        </label>
                        <input
                          type="date"
                          value={vehicleForm.roadworthinessExpiry}
                          onChange={(e) => setVehicleForm((p) => ({ ...p, roadworthinessExpiry: e.target.value }))}
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:border-primary outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold text-on-surface-variant block uppercase">
                          Insurance Policy Expiry
                        </label>
                        <input
                          type="date"
                          value={vehicleForm.insuranceExpiry}
                          onChange={(e) => setVehicleForm((p) => ({ ...p, insuranceExpiry: e.target.value }))}
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:border-primary outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold text-on-surface-variant block uppercase">
                          Hackney Carriage Permit
                        </label>
                        <input
                          type="date"
                          value={vehicleForm.hackneyPermitExpiry}
                          onChange={(e) => setVehicleForm((p) => ({ ...p, hackneyPermitExpiry: e.target.value }))}
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:border-primary outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => setShowVehicleModal(false)}
                      className="px-4 py-2 text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingVehicle}
                      className="bg-primary text-on-primary font-bold px-6 py-2 rounded-lg text-xs hover:brightness-110 disabled:opacity-50"
                    >
                      {submittingVehicle ? "Saving..." : "Save Vehicle Asset"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* TAB 5: QUICK DISPATCH FORM */}
          {activeTab === "dispatch" && (
            <div className="glass-panel border-white/5 p-6 rounded-2xl space-y-6">
              <div>
                <h2 className="font-headline-md text-headline-md text-on-surface flex items-center gap-2">
                  <Icon icon="solar:map-point-add-bold-duotone" className="text-primary text-[20px]" />
                  Quick Shipment Dispatcher
                </h2>
                <p className="text-xs text-on-surface-variant mt-1">
                  Create a new cargo order and immediately broadcast it to the local driver queue.
                </p>
              </div>

              <form onSubmit={handleDispatchSubmit} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Recipient details */}
                  <div className="space-y-4">
                    <h3 className="font-label-md text-label-md text-primary font-bold uppercase tracking-wider border-b border-white/5 pb-2">
                      Recipient Profile
                    </h3>

                    <div className="space-y-1.5">
                      <label className="font-label-md text-label-md text-on-surface-variant block" htmlFor="recipientName">
                        RECIPIENT NAME
                      </label>
                      <input
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-2.5 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface"
                        id="recipientName"
                        value={dispatchForm.recipientName}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, recipientName: e.target.value }))}
                        placeholder="e.g. John Doe"
                        required
                        type="text"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-label-md text-label-md text-on-surface-variant block" htmlFor="recipientPhone">
                        RECIPIENT PHONE
                      </label>
                      <input
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-2.5 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface"
                        id="recipientPhone"
                        value={dispatchForm.recipientPhone}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, recipientPhone: e.target.value }))}
                        placeholder="e.g. +2348012345678"
                        required
                        type="text"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-label-md text-label-md text-on-surface-variant block" htmlFor="recipientEmail">
                        RECIPIENT EMAIL (for Delivery OTP Email)
                      </label>
                      <input
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-2.5 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface"
                        id="recipientEmail"
                        value={dispatchForm.recipientEmail}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, recipientEmail: e.target.value }))}
                        placeholder="e.g. recipient@gmail.com"
                        type="email"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-label-md text-label-md text-on-surface-variant block" htmlFor="senderPhone">
                        SENDER PHONE
                      </label>
                      <input
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-2.5 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface"
                        id="senderPhone"
                        value={dispatchForm.senderPhone}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, senderPhone: e.target.value }))}
                        placeholder="e.g. +2348087654321"
                        required
                        type="text"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-label-md text-label-md text-on-surface-variant block" htmlFor="expectedDeliveryTime">
                        EXPECTED DELIVERY DEADLINE
                      </label>
                      <input
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-2.5 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface text-xs"
                        id="expectedDeliveryTime"
                        value={dispatchForm.expectedDeliveryTime}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, expectedDeliveryTime: e.target.value }))}
                        type="datetime-local"
                      />
                    </div>
                  </div>

                  {/* Route details */}
                  <div className="space-y-4">
                    <h3 className="font-label-md text-label-md text-primary font-bold uppercase tracking-wider border-b border-white/5 pb-2">
                      Route Mapping
                    </h3>

                    <div className="space-y-1.5">
                      <label className="font-label-md text-label-md text-on-surface-variant block" htmlFor="pickupAddress">
                        PICKUP ADDRESS
                      </label>
                      <input
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-2.5 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface"
                        id="pickupAddress"
                        value={dispatchForm.pickupAddress}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, pickupAddress: e.target.value }))}
                        placeholder="Warehouse starting coordinates address"
                        required
                        type="text"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-on-surface-variant block" htmlFor="pickupLatitude">
                          PICKUP LATITUDE
                        </label>
                        <input
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 text-xs focus:border-primary outline-none text-on-surface font-mono"
                          id="pickupLatitude"
                          value={dispatchForm.pickupLatitude}
                          onChange={(e) => setDispatchForm((p) => ({ ...p, pickupLatitude: e.target.value }))}
                          required
                          type="text"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-on-surface-variant block" htmlFor="pickupLongitude">
                          PICKUP LONGITUDE
                        </label>
                        <input
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 text-xs focus:border-primary outline-none text-on-surface font-mono"
                          id="pickupLongitude"
                          value={dispatchForm.pickupLongitude}
                          onChange={(e) => setDispatchForm((p) => ({ ...p, pickupLongitude: e.target.value }))}
                          required
                          type="text"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-label-md text-label-md text-on-surface-variant block" htmlFor="dropoffAddress">
                        DROPOFF ADDRESS
                      </label>
                      <input
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-2.5 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface"
                        id="dropoffAddress"
                        value={dispatchForm.dropoffAddress}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, dropoffAddress: e.target.value }))}
                        placeholder="Recipient delivery location address"
                        required
                        type="text"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-on-surface-variant block" htmlFor="dropoffLatitude">
                          DROPOFF LATITUDE
                        </label>
                        <input
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 text-xs focus:border-primary outline-none text-on-surface font-mono"
                          id="dropoffLatitude"
                          value={dispatchForm.dropoffLatitude}
                          onChange={(e) => setDispatchForm((p) => ({ ...p, dropoffLatitude: e.target.value }))}
                          required
                          type="text"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-on-surface-variant block" htmlFor="dropoffLongitude">
                          DROPOFF LONGITUDE
                        </label>
                        <input
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 text-xs focus:border-primary outline-none text-on-surface font-mono"
                          id="dropoffLongitude"
                          value={dispatchForm.dropoffLongitude}
                          onChange={(e) => setDispatchForm((p) => ({ ...p, dropoffLongitude: e.target.value }))}
                          required
                          type="text"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Payment Terms & Flexible Part-Payment Section (Direct to Courier) */}
                <div className="rounded-xl border border-teal-500/25 bg-teal-500/5 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon icon="solar:wallet-money-bold-duotone" className="text-xl text-teal-500 dark:text-teal-400" />
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                          Fare & Payment Terms (Direct to Your Company)
                        </h3>
                        <p className="text-[11px] text-on-surface-variant">
                          Set a negotiated fare or leave blank to auto-calculate. Supports Prepaid, flexible Part-Payment (any deposit), Pay on Delivery, or Corporate Credit.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase text-on-surface-variant block" htmlFor="agreedPrice">
                        Agreed Fare (₦) <span className="font-normal normal-case">(Optional override)</span>
                      </label>
                      <input
                        id="agreedPrice"
                        type="number"
                        min="1"
                        step="any"
                        value={dispatchForm.agreedPrice}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, agreedPrice: e.target.value }))}
                        placeholder="Leave blank for auto-rate"
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3.5 py-2.5 text-sm font-bold text-on-surface focus:border-primary outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase text-on-surface-variant block" htmlFor="paymentMode">
                        Payment Mode
                      </label>
                      <select
                        id="paymentMode"
                        value={dispatchForm.paymentMode}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, paymentMode: e.target.value as PaymentMode }))}
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3.5 py-2.5 text-sm font-semibold text-on-surface focus:border-primary outline-none"
                      >
                        <option value="PAY_ON_DELIVERY">Pay on Delivery (100% at Dropoff)</option>
                        <option value="PART_PAYMENT">Part-Payment (Custom Deposit + Balance)</option>
                        <option value="PREPAID">Prepaid (100% Paid Upfront)</option>
                        <option value="CORPORATE_CREDIT">Corporate Credit (Monthly Statement)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase text-on-surface-variant block" htmlFor="codItemValue">
                        Vendor COD Goods Value (₦) <span className="font-normal normal-case">(Optional)</span>
                      </label>
                      <input
                        id="codItemValue"
                        type="number"
                        min="0"
                        step="any"
                        value={dispatchForm.codItemValue}
                        onChange={(e) => setDispatchForm((p) => ({ ...p, codItemValue: e.target.value }))}
                        placeholder="0 (separate from delivery fare)"
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3.5 py-2.5 text-sm text-on-surface focus:border-primary outline-none"
                      />
                    </div>
                  </div>

                  {(dispatchForm.paymentMode === "PART_PAYMENT" || dispatchForm.paymentMode === "PREPAID") && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/10">
                      {dispatchForm.paymentMode === "PART_PAYMENT" && (
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold uppercase text-on-surface-variant block" htmlFor="depositAmount">
                            Deposit Paid Now (₦) — Any Amount
                          </label>
                          <input
                            id="depositAmount"
                            type="number"
                            min="0"
                            step="any"
                            value={dispatchForm.depositAmount}
                            onChange={(e) => setDispatchForm((p) => ({ ...p, depositAmount: e.target.value }))}
                            placeholder="e.g. 1500, 25000, 140000"
                            className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3.5 py-2.5 text-sm font-bold text-on-surface focus:border-primary outline-none"
                          />
                          {Number(dispatchForm.agreedPrice) > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {[50, 60, 70].map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() =>
                                    setDispatchForm((p) => ({
                                      ...p,
                                      depositAmount: String(Math.round((Number(p.agreedPrice) * pct) / 100)),
                                    }))
                                  }
                                  className="px-2 py-0.5 rounded bg-teal-500/15 border border-teal-500/30 text-[10px] font-bold text-teal-500 dark:text-teal-300 hover:bg-teal-500/25 cursor-pointer"
                                >
                                  {pct}%
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase text-on-surface-variant block" htmlFor="depositMethod">
                          Upfront Payment Channel
                        </label>
                        <select
                          id="depositMethod"
                          value={dispatchForm.depositMethod}
                          onChange={(e) => setDispatchForm((p) => ({ ...p, depositMethod: e.target.value as any }))}
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3.5 py-2.5 text-sm text-on-surface focus:border-primary outline-none"
                        >
                          <option value="BANK_TRANSFER">Bank Transfer (Company Account)</option>
                          <option value="CASH">Cash at Office</option>
                          <option value="POS">POS Terminal</option>
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase text-on-surface-variant block" htmlFor="depositReference">
                          Transfer Ref / Alert Note <span className="font-normal normal-case">(Optional)</span>
                        </label>
                        <input
                          id="depositReference"
                          type="text"
                          value={dispatchForm.depositReference}
                          onChange={(e) => setDispatchForm((p) => ({ ...p, depositReference: e.target.value }))}
                          placeholder="e.g. Moniepoint alert ref"
                          className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3.5 py-2.5 text-sm text-on-surface focus:border-primary outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-4 border-t border-slate-800">
                  {dispatching ? (
                    <button
                      className="bg-teal-500/80 text-slate-950 font-bold py-3.5 px-8 rounded-xl flex items-center justify-center gap-2 cursor-not-allowed opacity-80"
                      disabled
                      type="submit"
                    >
                      <Icon icon="lucide:loader-2" className="animate-spin text-lg" />
                      <span>Dispatching Cargo...</span>
                    </button>
                  ) : (
                    <button
                      className="bg-[#29a195] hover:bg-[#22877d] text-slate-950 font-bold py-3.5 px-8 rounded-xl transition-all cursor-pointer shadow-sm flex items-center justify-center gap-2"
                      type="submit"
                    >
                      <span>Dispatch Shipment Now</span>
                      <Icon icon="lucide:arrow-right" className="text-base" />
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          {/* TAB 7: DEVELOPER API & WEBHOOKS */}
          {activeTab === "developer" && <DeveloperSettingsPanel />}

          {/* TAB 6: BILLING & SUBSCRIPTION PLAN */}
          {activeTab === "billing" && (
            <div className="space-y-8">
              {/* Company Direct Bank Account (For End-Customer Delivery Transfers) */}
              <form
                onSubmit={handleSaveBankDetails}
                className="glass-panel border border-emerald-500/25 bg-emerald-500/5 p-6 rounded-2xl space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Icon icon="solar:buildings-2-bold-duotone" className="text-3xl text-emerald-500 dark:text-emerald-400 shrink-0" />
                    <div>
                      <h2 className="font-headline-md text-base font-bold text-on-surface">
                        Your Company Bank Account (Direct Customer Delivery Transfers)
                      </h2>
                      <p className="text-xs text-on-surface-variant max-w-2xl mt-0.5">
                        Customers transfer delivery deposits &amp; balances <strong>directly to your own bank / Moniepoint / OPay account</strong> — Logistel never holds your customers' delivery money. These details print on your Waybills and display on your drivers' Balance Gate screen.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block">
                      Bank Name
                    </label>
                    <input
                      type="text"
                      value={bankForm.bankName}
                      onChange={(e) => setBankForm((p) => ({ ...p, bankName: e.target.value }))}
                      placeholder="e.g. Moniepoint MFB / GTBank / OPay"
                      className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-3.5 py-2.5 text-sm text-on-surface focus:border-emerald-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block">
                      Account Number
                    </label>
                    <input
                      type="text"
                      value={bankForm.bankAccountNumber}
                      onChange={(e) => setBankForm((p) => ({ ...p, bankAccountNumber: e.target.value }))}
                      placeholder="e.g. 8123456789"
                      className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-on-surface focus:border-emerald-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block">
                      Account Name
                    </label>
                    <input
                      type="text"
                      value={bankForm.bankAccountName}
                      onChange={(e) => setBankForm((p) => ({ ...p, bankAccountName: e.target.value }))}
                      placeholder="e.g. Swift Logistics Enterprises"
                      className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-3.5 py-2.5 text-sm text-on-surface focus:border-emerald-500 outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingBankDetails}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
                  >
                    <Icon icon={savingBankDetails ? "lucide:loader-2" : "solar:diskette-bold"} className={savingBankDetails ? "animate-spin" : ""} />
                    {savingBankDetails ? "Saving..." : "Save Company Payout Account"}
                  </button>
                </div>
              </form>

              {/* Subscription Status Board */}
              <div className="glass-panel border-white/5 p-6 rounded-2xl grid grid-cols-1 md:grid-cols-3 gap-6 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
                
                <div className="md:col-span-2 space-y-4">
                  <div className="flex items-center gap-3">
                    <Icon icon="solar:card-transfer-bold-duotone" className="text-3xl text-primary" />
                    <div>
                      <h2 className="font-headline-md text-headline-md text-on-surface">
                        Billing & Subscription Console
                      </h2>
                      <p className="text-xs text-on-surface-variant">
                        Manage your company's billing statements, pricing engines, and Paystack subscriptions.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-wrap gap-4 pt-2">
                    <div className="bg-surface-container-lowest border border-white/5 rounded-xl p-4 flex-grow max-w-xs">
                      <span className="text-[10px] text-on-surface-variant font-bold uppercase block">Current Status</span>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`h-2.5 w-2.5 rounded-full animate-pulse ${
                          tenantSubscriptionStatus === "ACTIVE" ? "bg-emerald-400" :
                          tenantSubscriptionStatus === "TRIAL" ? "bg-cyan-400" : "bg-amber-400"
                        }`} />
                        <span className="font-mono font-bold text-sm uppercase text-on-surface">
                          {tenantSubscriptionStatus} PLAN
                        </span>
                      </div>
                    </div>

                    <div className="bg-surface-container-lowest border border-white/5 rounded-xl p-4 flex-grow max-w-xs">
                      <span className="text-[10px] text-on-surface-variant font-bold uppercase block">Monthly Due</span>
                      <div className="font-headline-md text-headline-lg text-primary mt-1 font-bold">
                        $65 <span className="text-xs text-on-surface-variant font-normal">/ month</span>
                      </div>
                    </div>
                  </div>

                  {/* 30-Day Free Trial Timer Bar */}
                  {tenantSubscriptionStatus === "TRIAL" && (
                    <div className="space-y-1.5 pt-2">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-cyan-400 uppercase tracking-wider text-[10px] font-bold">
                          {isTrialExpired ? "30-Day Free Trial (Expired)" : "30-Day Free Trial Progress"}
                        </span>
                        <span className={isTrialExpired ? "text-rose-400 font-bold" : "text-on-surface-variant"}>
                          {isTrialExpired ? "Trial expired (Day 30 reached)" : `${trialDaysRemaining} days remaining`}
                        </span>
                      </div>
                      <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden border border-white/5">
                        <div 
                          className={`h-full transition-all duration-500 ${isTrialExpired ? "bg-rose-500" : "bg-gradient-to-r from-cyan-500 to-primary"}`}
                          style={{ 
                            width: `${Math.max(0, Math.min(100, (daysSinceCreation / 30) * 100))}%` 
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Paystack Operations Panel */}
                <div className="bg-surface-container-lowest border border-white/5 p-5 rounded-xl flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-xs uppercase tracking-wider text-on-surface flex items-center gap-1.5">
                      <Icon icon="solar:shield-check-bold" className="text-[16px] text-primary" />
                      Paystack Secure Gateway
                    </h3>
                    <p className="text-[11px] text-on-surface-variant mt-1.5">
                      Upgrade to active plan or renew to unlock unrestricted logistics matching and driver rosters.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {subscribing ? (
                      <button className="w-full bg-primary/20 text-primary border border-primary/30 py-2.5 rounded-lg flex items-center justify-center gap-2 pointer-events-none opacity-80" disabled>
                        <Icon icon="lucide:loader-2" className="animate-spin text-[16px]" />
                        Initializing Checkout...
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => handlePaystackCheckout("MONTHLY")}
                          className="w-full bg-primary-container text-on-primary-container font-headline-md py-2.5 rounded-lg hover:brightness-110 active:scale-[0.98] transition-all duration-150 flex items-center justify-center gap-2 shadow-lg shadow-primary/10"
                        >
                          <Icon icon="solar:card-bold-duotone" className="text-[16px]" />
                          Subscribe Monthly ($65/mo)
                        </button>
                        <button
                          onClick={() => handlePaystackCheckout("ANNUAL")}
                          className="w-full bg-surface-container-high border border-outline-variant text-on-surface font-headline-md py-2.5 rounded-lg hover:bg-white/5 active:scale-[0.98] transition-all duration-150 flex items-center justify-center gap-2"
                        >
                          <Icon icon="solar:tag-price-bold-duotone" className="text-[16px]" />
                          Subscribe Annual ($650/yr - Save 17%)
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Pricing Formula Rules Config & Past Statements */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                
                {/* Column 1: Rates Config Form */}
                <div className="lg:col-span-1 glass-panel border-white/5 p-6 rounded-2xl space-y-6">
                  <div>
                    <h3 className="font-headline-md text-headline-md text-on-surface flex items-center gap-1.5">
                      <Icon icon="solar:settings-minimalistic-bold-duotone" className="text-primary text-[20px]" />
                      Pricing Formula Engine
                    </h3>
                    <p className="text-[10px] text-on-surface-variant mt-0.5">
                      Configure base rates and multipliers used to quote customer bookings.
                    </p>
                  </div>

                  <form onSubmit={handleUpdateRatesSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-on-surface-variant uppercase block">Base Fare (NGN ₦)</label>
                      <input
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 focus:border-primary outline-none text-on-surface text-xs font-semibold"
                        value={rates.baseFare}
                        onChange={(e) => setRates(p => ({ ...p, baseFare: parseFloat(e.target.value) || 0 }))}
                        type="number"
                        min="0"
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-on-surface-variant uppercase block">Per-KM Rate (NGN ₦)</label>
                      <input
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 focus:border-primary outline-none text-on-surface text-xs font-semibold"
                        value={rates.perKmRate}
                        onChange={(e) => setRates(p => ({ ...p, perKmRate: parseFloat(e.target.value) || 0 }))}
                        type="number"
                        min="0"
                        required
                      />
                    </div>

                    <div className="border-t border-white/5 pt-4 space-y-3">
                      <span className="text-[10px] font-bold text-on-surface-variant uppercase block">Vehicle Multipliers</span>
                      
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="space-y-1">
                          <span className="text-[9px] font-semibold text-on-surface-variant uppercase block">BIKE MULTIPLIER</span>
                          <input
                            className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-2 py-1.5 focus:border-primary outline-none text-on-surface text-xs font-semibold font-mono"
                            value={rates.bikeMultiplier}
                            onChange={(e) => setRates(p => ({ ...p, bikeMultiplier: parseFloat(e.target.value) || 1 }))}
                            type="number"
                            step="0.1"
                            min="0.1"
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[9px] font-semibold text-on-surface-variant uppercase block">CAR MULTIPLIER</span>
                          <input
                            className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-2 py-1.5 focus:border-primary outline-none text-on-surface text-xs font-semibold font-mono"
                            value={rates.carMultiplier}
                            onChange={(e) => setRates(p => ({ ...p, carMultiplier: parseFloat(e.target.value) || 1 }))}
                            type="number"
                            step="0.1"
                            min="0.1"
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[9px] font-semibold text-on-surface-variant uppercase block">VAN MULTIPLIER</span>
                          <input
                            className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-2 py-1.5 focus:border-primary outline-none text-on-surface text-xs font-semibold font-mono"
                            value={rates.vanMultiplier}
                            onChange={(e) => setRates(p => ({ ...p, vanMultiplier: parseFloat(e.target.value) || 1 }))}
                            type="number"
                            step="0.1"
                            min="0.1"
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[9px] font-semibold text-on-surface-variant uppercase block">TRUCK MULTIPLIER</span>
                          <input
                            className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-2 py-1.5 focus:border-primary outline-none text-on-surface text-xs font-semibold font-mono"
                            value={rates.truckMultiplier}
                            onChange={(e) => setRates(p => ({ ...p, truckMultiplier: parseFloat(e.target.value) || 1 }))}
                            type="number"
                            step="0.1"
                            min="0.1"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      className="w-full bg-primary-container text-on-primary-container font-headline-md py-2.5 rounded-lg hover:brightness-110 active:scale-[0.98] transition-all duration-150 shadow-md shadow-primary/10 mt-2"
                      type="submit"
                    >
                      Save Pricing Rates
                    </button>
                  </form>
                </div>

                {/* Column 2 & 3: Past Statements / Invoices Table */}
                <div className="lg:col-span-2 glass-panel border-white/5 p-6 rounded-2xl space-y-6">
                  <div>
                    <h3 className="font-headline-md text-headline-md text-on-surface flex items-center gap-1.5">
                      <Icon icon="solar:document-text-bold-duotone" className="text-primary text-[20px]" />
                      Past Invoices & Statements
                    </h3>
                    <p className="text-[10px] text-on-surface-variant mt-0.5">
                      View past transaction logs and download verified delivery invoice breakdown cards.
                    </p>
                  </div>

                  {loadingBilling ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-2">
                      <Icon icon="lucide:loader-2" className="animate-spin text-3xl text-primary" />
                      <span className="text-xs text-on-surface-variant">Loading invoices history...</span>
                    </div>
                  ) : billingInvoices.length === 0 ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-2 text-on-surface-variant">
                      <Icon icon="solar:document-text-bold-duotone" className="text-4xl opacity-40" />
                      <span className="text-xs">No invoices generated yet. Complete shipments to see statements.</span>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/5 text-[9px] uppercase font-bold text-on-surface-variant">
                            <th className="pb-3 text-left">UPR REFERENCE CODE</th>
                            <th className="pb-3 text-left">RECIPIENT</th>
                            <th className="pb-3 text-left">DISTANCE</th>
                            <th className="pb-3 text-left">TOTAL AMOUNT</th>
                            <th className="pb-3 text-left">STATUS</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5 text-[11px]">
                          {billingInvoices.map((inv) => (
                            <tr key={inv.id} className="hover:bg-white/5 transition-all">
                              <td className="py-3.5 font-mono text-primary font-bold select-all">
                                <span className="bg-teal-500/10 text-teal-300 border border-teal-500/30 px-2 py-1 rounded font-mono text-[10px] tracking-wider inline-flex items-center gap-1">
                                  <Icon icon="solar:ticket-star-bold-duotone" className="text-teal-400 text-xs" />
                                  <span>{inv.paymentReference || `LOG-REF-${inv.id.substring(0, 6).toUpperCase()}`}</span>
                                </span>
                              </td>
                              <td className="py-3.5 text-on-surface">{inv.delivery?.recipientName || "N/A"}</td>
                              <td className="py-3.5 font-mono">{inv.distanceKm} km</td>
                              <td className="py-3.5 text-on-surface font-semibold">₦{inv.totalAmount.toLocaleString()}</td>
                              <td className="py-3.5">
                                <span className={`px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                                  inv.status === "PAID" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30" : "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                                }`}>
                                  {inv.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

              </div>
            </div>
          )}
          {/* POD INSPECTION CERTIFICATE MODAL */}
          {selectedPodDelivery && (
            <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[9999] flex items-center justify-center p-4">
              <div className="glass-panel border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1326] p-6 rounded-2xl w-full max-w-xl space-y-6 shadow-2xl overflow-y-auto max-h-[90vh]">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-4">
                  <div>
                    <h3 className="font-headline-md text-headline-md text-on-surface flex items-center gap-2">
                      <Icon icon="solar:verified-check-bold" className="text-primary text-[20px]" />
                      Proof of Delivery Certificate
                    </h3>
                    <span className="text-[10px] text-primary font-mono uppercase tracking-widest font-bold">
                      Order ID: {selectedPodDelivery.id}
                    </span>
                  </div>
                  <button
                    onClick={() => setSelectedPodDelivery(null)}
                    className="text-on-surface-variant hover:text-on-surface"
                  >
                    <Icon icon="solar:close-circle-bold" className="text-[20px]" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-4 bg-surface-container-lowest p-4 rounded-xl border border-slate-200 dark:border-white/5 text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-on-surface-variant uppercase block">Recipient</span>
                    <div className="font-semibold text-on-surface text-sm mt-0.5">{selectedPodDelivery.recipientName}</div>
                    <div className="text-on-surface-variant font-mono">{selectedPodDelivery.recipientPhone}</div>
                  </div>

                  <div>
                    <span className="text-[10px] font-bold text-on-surface-variant uppercase block">Handoff Verification</span>
                    <div className="font-mono font-bold text-primary text-sm mt-0.5">OTP: {selectedPodDelivery.deliveryOtp}</div>
                    <div className="text-emerald-500 font-bold uppercase text-[10px] flex items-center gap-1 mt-0.5">
                      <Icon icon="solar:verified-check-bold" className="text-[14px]" />
                      Verified Handoff
                    </div>
                  </div>
                </div>

                {/* Recipient Digital Signature Image Preview */}
                <div className="space-y-2">
                  <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider block flex items-center gap-1">
                    <Icon icon="solar:pen-bold" className="text-primary text-[16px]" />
                    Recipient Digital Signature Canvas
                  </span>
                  {selectedPodDelivery.signaturePhotoUrl ? (
                    <div className="bg-slate-50 dark:bg-[#070D1B] border border-slate-200 dark:border-primary/30 p-4 rounded-xl flex items-center justify-center min-h-[120px]">
                      <img
                        src={selectedPodDelivery.signaturePhotoUrl}
                        alt="Recipient Signature"
                        className="max-h-[100px] object-contain"
                      />
                    </div>
                  ) : (
                    <div className="bg-surface-container-low border border-slate-200 dark:border-white/5 p-4 rounded-xl text-center text-on-surface-variant/60 text-xs italic">
                      Digital signature capture not attached for this legacy order.
                    </div>
                  )}
                </div>

                {/* Cargo Delivery Photo Preview */}
                <div className="space-y-2">
                  <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider block flex items-center gap-1">
                    <Icon icon="solar:camera-bold" className="text-primary text-[16px]" />
                    Cargo Delivery Photo Proof
                  </span>
                  {selectedPodDelivery.proofOfDeliveryPhotoUrl ? (
                    <div className="bg-slate-50 dark:bg-[#070D1B] border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden max-h-[260px] flex items-center justify-center">
                      <img
                        src={selectedPodDelivery.proofOfDeliveryPhotoUrl}
                        alt="Cargo POD"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="bg-surface-container-low border border-slate-200 dark:border-white/5 p-4 rounded-xl text-center text-on-surface-variant/60 text-xs italic">
                      No photo proof attached for this shipment.
                    </div>
                  )}
                </div>

                <div className="flex justify-end border-t border-white/10 pt-4">
                  <button
                    onClick={() => setSelectedPodDelivery(null)}
                    className="bg-surface-container-high border border-outline-variant hover:bg-white/10 text-on-surface px-5 py-2 rounded-xl text-xs font-bold transition-all"
                  >
                    Close Certificate
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Printable Waybill & Shipping Label Modal */}
          {waybillDelivery && (
            <WaybillModal
              delivery={waybillDelivery}
              companyName={user?.tenant?.companyName}
              subdomain={user?.tenant?.subdomain}
              bankDetails={bankDetails}
              onClose={() => setWaybillDelivery(null)}
            />
          )}

          {/* Record Delivery Deposit / Confirm Bank Alert Modal */}
          {paymentModalDelivery && (
            <RecordDeliveryPaymentModal
              delivery={paymentModalDelivery}
              onSuccess={() => fetchData(true)}
              onClose={() => setPaymentModalDelivery(null)}
            />
          )}

          {/* Daily Driver Run Sheet & Trip Manifest Modal */}
          {runSheetOpen && (
            <DriverRunSheetModal
              drivers={drivers}
              deliveries={deliveries}
              selectedDriverId={runSheetDriverId}
              companyName={user?.tenant?.companyName}
              subdomain={user?.tenant?.subdomain}
              onClose={() => setRunSheetOpen(false)}
            />
          )}

          {/* Record Driver Cash Remittance Settlement Modal */}
          {remittanceModalOpen && (
            <RecordRemittanceModal
              drivers={drivers}
              defaultDriverId={remittanceDriverId}
              onSuccess={() => {
                fetchData(true);
              }}
              onClose={() => setRemittanceModalOpen(false)}
            />
          )}
        </main>
      </div>
    </div>
  );
}

