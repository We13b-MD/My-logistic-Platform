import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { driverApi } from "@/api/driver.api";
import { deliveryApi } from "@/api/delivery.api";
import { tenantApi } from "@/api/tenant.api";
import { toast } from "sonner";
import { Delivery, DriverProfile, TenantBankDetails } from "@/types";
import { SignatureCanvas } from "@/components/SignatureCanvas";
import { Icon } from "@iconify/react";
import { LogistelLogo } from "@/components/LogistelLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useOsrmRoute } from "@/utils/useOsrmRoute";
import { useNavigationAudio } from "@/utils/useNavigatorAudio";


// Leaflet imports
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Resolve Leaflet marker asset bundle issues in React
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

// Custom colored markers for visual clarity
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


// Helper to smoothly follow driver and zoom to street-level (zoom 17) while navigating
function MapRecenter({
  lat,
  lng,
  isNavigating,
  routeCoords,
}: {
  lat?: number;
  lng?: number;
  isNavigating: boolean;
  routeCoords?: [number, number][];
}) {
  const map = useMap();

  // Invalidate map size on mount and navigation mode change so tiles always render
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 200);
    return () => clearTimeout(timer);
  }, [map, isNavigating]);

  // Street-level camera follow (zoom 17 shows driveways, streets, and road labels)
  useEffect(() => {
    if (lat && lng && isNavigating) {
      map.setView([lat, lng], 17, { animate: true });
    }
  }, [lat, lng, isNavigating, map]);

  // When route is loaded and not in street navigation, frame full trip corridor
  useEffect(() => {
    if (!isNavigating && routeCoords && routeCoords.length > 1) {
      try {
        const bounds = L.latLngBounds(routeCoords.map(([rLat, rLng]) => [rLat, rLng]));
        map.fitBounds(bounds, { padding: [50, 50] });
      } catch (e) {
        // fallback
      }
    }
  }, [isNavigating, routeCoords, map]);

  return null;
}


export function DriverDashboardPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();


  // Driver Profile States
  const [driverProfile, setDriverProfile] = useState<DriverProfile | null>(null);
  const [isProfileLoaded, setIsProfileLoaded] = useState(false);
  const [submittingProfile, setSubmittingProfile] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Profile Form State
  const [profileForm, setProfileForm] = useState({
    vehicleType: "BIKE",
    licenseNumber: "",
  });

  // Online GPS Queue States
  const [isOnline, setIsOnline] = useState(false);
  const [companyBankDetails, setCompanyBankDetails] = useState<TenantBankDetails | null>(null);
  const [collectingBalance, setCollectingBalance] = useState(false);

  useEffect(() => {
    tenantApi
      .getBankDetails()
      .then((res) => {
        if (res.data?.status === "success" && res.data?.data) {
          setCompanyBankDetails(res.data.data);
        }
      })
      .catch(() => {});
  }, []);
  const [togglingOnline, setTogglingOnline] = useState(false);

  // Fuel & Telematics State
  const [fuelLevel, setFuelLevel] = useState<number>(12); // Default to 12% Low Fuel Alert state
  const [showRefuelModal, setShowRefuelModal] = useState(false);
  const [refuelLiters, setRefuelLiters] = useState("5.0");
  const [requestingVoucher, setRequestingVoucher] = useState(false);

  const handleRequestVoucher = () => {
    setRequestingVoucher(true);
    setTimeout(() => {
      setRequestingVoucher(false);
      toast.success("Emergency Refuel Voucher (₦6,025) requested! Dispatcher notified.");
    }, 1000);
  };

  const handleCompleteRefuel = (e: React.FormEvent) => {
    e.preventDefault();
    const liters = parseFloat(refuelLiters) || 5.0;
    const cost = liters * 1205;
    setFuelLevel(100);
    setShowRefuelModal(false);
    toast.success(`Gas station top-up logged! (${liters}L = ₦${cost.toLocaleString()}). Fuel tank at 100%.`);
  };

  // Active Job & POD States
  const [activeDelivery, setActiveDelivery] = useState<Delivery | null>(null);
  const [loadingJob, setLoadingJob] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [otpInput, setOtpInput] = useState("");
  const [jobHistory, setJobHistory] = useState<Delivery[]>([]);

  // Available Dispatch Pool States
  const [availableJobs, setAvailableJobs] = useState<Delivery[]>([]);
  const [loadingAvailable, setLoadingAvailable] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  // ─── Custom In-App Navigator States ───
  const [liveCoords, setLiveCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [liveMetersToTurn, setLiveMetersToTurn] = useState<number | null>(null);
  const [isNavigatingInApp, setIsNavigatingInApp] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [mapLayerType, setMapLayerType] = useState<"streets" | "satellite">("streets");
  // Default to dropoff (customer in Yaba) so driver gets the full trip route with all turns
  const [navTarget, setNavTarget] = useState<"dropoff" | "pickup">("dropoff");
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [requestingGps, setRequestingGps] = useState(false);

  // Manual Trigger to force browser GPS permission prompt and lock Mende location
  const requestGpsFix = () => {
    if (!navigator.geolocation) {
      setGpsError("Geolocation is not supported by your mobile browser.");
      toast.error("Geolocation not supported by your browser");
      return;
    }

    setRequestingGps(true);
    setGpsError(null);

    // Fast network fix (cell tower / Wi-Fi - works instantly in 100ms)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLiveCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsAccuracy(Math.round(pos.coords.accuracy));
        setRequestingGps(false);
        setGpsError(null);
        toast.success(`Live GPS Connected! Located device (±${Math.round(pos.coords.accuracy)}m)`);
      },
      (fastErr) => {
        console.warn("[GPS] Quick network fix failed, trying satellite:", fastErr.message);
        // Fallback to high-accuracy satellite with 15s timeout
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setLiveCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            setGpsAccuracy(Math.round(pos.coords.accuracy));
            setRequestingGps(false);
            setGpsError(null);
            toast.success(`Satellite GPS Connected! (±${Math.round(pos.coords.accuracy)}m)`);
          },
          (err) => {
            setRequestingGps(false);
            if (err.code === 1) {
              setGpsError("Location Permission Denied: Tap the lock icon in your browser address bar and set Location to Allow.");
              toast.error("Location permission denied. Please allow location in your browser settings.");
            } else if (err.code === 2) {
              setGpsError("Location Unavailable: Please make sure Location / GPS is turned ON in your phone settings.");
              toast.error("Phone GPS unavailable. Turn on Location Services.");
            } else {
              setGpsError("GPS Timeout: Searching for satellite signal... Try stepping under open sky.");
              toast.error("GPS timed out. Step outside under open sky and retry.");
            }
          },
          { enableHighAccuracy: true, timeout: 15000 }
        );
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
    );
  };

  // Always route from driver's actual real-time location to the selected target
  const navOriginLat = liveCoords?.lat || driverProfile?.lastLatitude || activeDelivery?.pickupLatitude;
  const navOriginLng = liveCoords?.lng || driverProfile?.lastLongitude || activeDelivery?.pickupLongitude;
  const navDestLat = navTarget === "pickup" ? activeDelivery?.pickupLatitude : activeDelivery?.dropoffLatitude;
  const navDestLng = navTarget === "pickup" ? activeDelivery?.pickupLongitude : activeDelivery?.dropoffLongitude;

  // OSRM road route geometry for driver navigation with live distance, ETA & turn steps
  const { routeCoords, distanceKm, durationMins, durationRange, steps } = useOsrmRoute(
    navOriginLat,
    navOriginLng,
    navDestLat,
    navDestLng,
    driverProfile?.vehicleType
  );

  // Audio Guidance & Screen-Wake Engine
  const { speak, isMuted, toggleMute, isWakeLocked } = useNavigationAudio(isNavigatingInApp);
  const lastSpokenStepRef = useRef<number>(-1);
  const approachAnnouncedRef = useRef<boolean>(false);
  const lastPeriodicAnnounceTimeRef = useRef<number>(0);

  // 1. Google Maps-style multi-stage voice guidance:
  //    - Stage A: Speaks initial maneuver with distance ("In 450 meters, turn right onto...")
  //    - Stage B: Approach reminder at 100m ("In 100 meters, turn right...")
  //    - Stage C: Periodic update every 35s on long road stretches ("Continue straight for 400 meters")
  useEffect(() => {
    if (!isNavigatingInApp || !steps.length) {
      lastSpokenStepRef.current = -1;
      approachAnnouncedRef.current = false;
      return;
    }

    const currentStep = steps[currentStepIndex];
    if (!currentStep) return;

    // Stage A: Initial Step Entrance Announcement
    if (lastSpokenStepRef.current !== currentStepIndex) {
      lastSpokenStepRef.current = currentStepIndex;
      approachAnnouncedRef.current = false;
      lastPeriodicAnnounceTimeRef.current = Date.now();

      const initialDist = currentStep.distanceMeters || liveMetersToTurn;
      if (initialDist && initialDist > 60 && currentStepIndex > 0) {
        speak(`In ${initialDist} meters, ${currentStep.instruction.toLowerCase()}`);
      } else {
        speak(currentStep.instruction);
      }
      return;
    }

    // Stage B: Approach Reminder (when within 70m - 130m of upcoming turn)
    if (
      liveMetersToTurn !== null &&
      liveMetersToTurn >= 70 &&
      liveMetersToTurn <= 130 &&
      !approachAnnouncedRef.current &&
      (currentStep.distanceMeters || 0) > 150
    ) {
      approachAnnouncedRef.current = true;
      speak(`In 100 meters, ${currentStep.instruction.toLowerCase()}`);
      return;
    }

    // Stage C: Periodic Reassurance for Long Stretches (every 35s of driving on a straight road > 200m)
    const now = Date.now();
    if (
      liveMetersToTurn !== null &&
      liveMetersToTurn > 200 &&
      now - lastPeriodicAnnounceTimeRef.current > 35000
    ) {
      lastPeriodicAnnounceTimeRef.current = now;
      const roundedDist = Math.round(liveMetersToTurn / 50) * 50;
      speak(`Continue straight for ${roundedDist} meters`);
    }
  }, [isNavigatingInApp, currentStepIndex, steps, liveMetersToTurn, speak]);

  // 2. Continuous real-time GPS distance countdown, imminent turn prompt at 35m & auto-advance
  useEffect(() => {
    if (!isNavigatingInApp || !steps.length) return;

    const currentStep = steps[currentStepIndex];
    if (!currentStep) return;

    const driverLat = liveCoords?.lat || driverProfile?.lastLatitude || activeDelivery?.pickupLatitude;
    const driverLng = liveCoords?.lng || driverProfile?.lastLongitude || activeDelivery?.pickupLongitude;
    if (driverLat && driverLng && currentStep.location) {
      const dLat = (driverLat - currentStep.location[0]) * 111320;
      const dLng = (driverLng - currentStep.location[1]) * 111320 * Math.cos((driverLat * Math.PI) / 180);
      const distToTurnMeters = Math.round(Math.sqrt(dLat * dLat + dLng * dLng));

      // Update HUD banner countdown in real-time
      setLiveMetersToTurn(distToTurnMeters);

      // When driver is within 35m of the turn junction, announce imminent turn and advance
      if (distToTurnMeters <= 35) {
        if (currentStepIndex < steps.length - 1) {
          speak(currentStep.instruction);
          setCurrentStepIndex((prev) => prev + 1);
        } else if (currentStepIndex === steps.length - 1 && distToTurnMeters <= 25) {
          speak("You have arrived at your destination");
        }
      }
    }
  }, [isNavigatingInApp, currentStepIndex, steps, liveCoords?.lat, liveCoords?.lng, driverProfile?.lastLatitude, driverProfile?.lastLongitude, activeDelivery?.pickupLatitude, activeDelivery?.pickupLongitude, speak]);










  // Approach A: Smart Default Navigation Launcher (Detects iOS, Android, or Desktop)
  const launchSmartNavigation = (provider?: "smart" | "google" | "waze" | "apple") => {
    if (!activeDelivery) return;

    // Determine current target destination based on selected nav target (default: customer dropoff)
    const isPickupTarget = navTarget === "pickup";
    const targetLat = isPickupTarget ? activeDelivery.pickupLatitude : activeDelivery.dropoffLatitude;
    const targetLng = isPickupTarget ? activeDelivery.pickupLongitude : activeDelivery.dropoffLongitude;
    const targetLabel = encodeURIComponent(isPickupTarget ? activeDelivery.pickupAddress : activeDelivery.dropoffAddress);

    // Device detection
    const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera || "";
    const isIOS = /iPad|iPhone|iPod/.test(userAgent) && !(window as any).MSStream;
    const isAndroid = /android/i.test(userAgent);

    let chosen = provider || "smart";
    if (chosen === "smart") {
      chosen = isIOS ? "apple" : "google";
    }

    if (chosen === "waze") {
      // Waze deep link
      window.open(`https://waze.com/ul?ll=${targetLat},${targetLng}&navigate=yes`, "_blank");
      toast.success("Launching Waze Navigation...");
      return;
    }

    if (chosen === "apple") {
      // Apple Maps navigation intent (native on iOS, falls back gracefully)
      if (isIOS) {
        window.location.href = `maps://maps.apple.com/?daddr=${targetLat},${targetLng}&q=${targetLabel}&dirflg=d`;
      } else {
        window.open(`https://maps.apple.com/?daddr=${targetLat},${targetLng}&q=${targetLabel}&dirflg=d`, "_blank");
      }
      toast.success("Launching Apple Maps Navigation...");
      return;
    }

    // Google Maps navigation intent (Vehicle-aware: two-wheeler mode for bikes vs driving mode for cars/vans)
    const isBike = driverProfile?.vehicleType === "BIKE";
    const googleMode = isBike ? "l" : "d";
    const travelMode = isBike ? "two_wheeler" : "driving";

    if (isAndroid) {
      window.location.href = `google.navigation:q=${targetLat},${targetLng}&mode=${googleMode}`;
    } else {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${targetLat},${targetLng}&travelmode=${travelMode}`, "_blank");
    }
    toast.success(`Launching Turn-by-Turn Navigation (${isBike ? "Motorbike" : "Car/Van"} Mode)...`);
  };

  // Proof of Delivery (POD) Canvas & Photo States
  const [showPodModal, setShowPodModal] = useState(false);
  const [signatureBase64, setSignatureBase64] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [uploadingPod, setUploadingPod] = useState(false);

  // 1. Fetch & Check Driver Profile
  const loadDriverProfile = async () => {
    try {
      setIsProfileLoaded(false);
      const res = await driverApi.getProfile();
      if (res.data?.status === "success" && res.data?.data) {
        const profile = res.data.data;
        setDriverProfile(profile);
        setIsOnline(true);

        // Auto-set Online in backend when logging in / opening the driver portal
        if (!profile.isOnline) {
          if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                driverApi.toggleOnlineStatus({
                  isOnline: true,
                  latitude: pos.coords.latitude,
                  longitude: pos.coords.longitude,
                }).catch((e) => console.warn("Auto-online coordinate sync:", e));
              },
              () => {
                driverApi.toggleOnlineStatus({ isOnline: true }).catch((e) => console.warn("Auto-online sync:", e));
              },
              { timeout: 5000 }
            );
          } else {
            driverApi.toggleOnlineStatus({ isOnline: true }).catch((e) => console.warn("Auto-online sync:", e));
          }
        }
      } else {
        setDriverProfile(null);
      }
    } catch (error: any) {
      if (error.response?.status === 404) {
        setDriverProfile(null);
      } else {
        console.error("Driver profile check failed:", error);
        toast.error("Failed to authenticate driver credentials.");
      }
    } finally {
      setIsProfileLoaded(true);
    }
  };

  // 2. Fetch Assigned Delivery Tasks
  const fetchDeliveries = async (profileId: string) => {
    try {
      setLoadingJob(true);
      const res = await deliveryApi.list();
      if (res.data?.status === "success" && res.data?.data) {
        const list: Delivery[] = res.data.data;

        // Active delivery assigned to this driver
        const active = list.find(
          (d) =>
            d.driverId === profileId &&
            ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(d.status)
        );
        setActiveDelivery(active || null);

        // Filter past deliveries completed/cancelled
        const history = list.filter(
          (d) => d.driverId === profileId && ["DELIVERED", "CANCELLED"].includes(d.status)
        );
        setJobHistory(history);
      }
    } catch (error) {
      console.error("Failed to load driver cargo jobs:", error);
    } finally {
      setLoadingJob(false);
    }
  };

  useEffect(() => {
    loadDriverProfile();
  }, []);

  // When profile is loaded and found, load the driver's deliveries
  useEffect(() => {
    if (driverProfile?.id) {
      fetchDeliveries(driverProfile.id);
    }
  }, [driverProfile?.id]);

  // Tier 2 Enforced Telemetry: Automatically activate online state when assigned an active cargo delivery
  useEffect(() => {
    if (activeDelivery && !isOnline) {
      setIsOnline(true);
      submitStatusToggle(true);
    }
  }, [activeDelivery?.id]);

  // Automated Silent GPS Streaming Loop (Tier 2 Enforced Telemetry)
  useEffect(() => {
    let watchId: number | null = null;
    let heartbeatInterval: any = null;
    let lastPushedAt = 0;
    const MIN_SERVER_PUSH_INTERVAL_MS = 15_000; // Local UI updates every second; backend synced every 15s

    const pushLocation = async (lat: number, lng: number, force = false) => {
      const now = Date.now();
      if (!force && now - lastPushedAt < MIN_SERVER_PUSH_INTERVAL_MS) {
        return;
      }
      lastPushedAt = now;
      try {
        await driverApi.toggleOnlineStatus({
          isOnline: true,
          latitude: lat,
          longitude: lng,
        });
      } catch (err: any) {
        console.warn("[Telemetry] Silent background location push failed:", err.message);
      }
    };

    if (navigator.geolocation) {
      // 1. Instant Network/Cell-Tower Fix (Works in 100ms even indoors in Mende)
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLiveCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setGpsAccuracy(Math.round(pos.coords.accuracy));
          setGpsError(null);
          pushLocation(pos.coords.latitude, pos.coords.longitude, true);
        },
        (err) => {
          console.warn("[Telemetry] Fast fix warning:", err.message);
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );

      // 2. High-Accuracy Satellite Watcher (Smooth 1s local UI + throttled 15s server push)
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          setLiveCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setGpsAccuracy(Math.round(pos.coords.accuracy));
          setGpsError(null);
          pushLocation(pos.coords.latitude, pos.coords.longitude);
        },
        (err) => {
          console.warn("[Telemetry] Geolocation watch warning:", err.message);
          if (err.code === 1) {
            setGpsError("Location Permission Denied: Tap the lock icon in your browser address bar and set Location to Allow.");
          } else if (err.code === 2) {
            setGpsError("Location Unavailable: Ensure Phone GPS is switched ON in phone settings.");
          }
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
      );

      // 3. Fallback Continuous Heartbeat Ping (every 15s — keeps 2-min Watchdog Sentinel green without flooding server)
      heartbeatInterval = setInterval(() => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setLiveCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            setGpsAccuracy(Math.round(pos.coords.accuracy));
            setGpsError(null);
            pushLocation(pos.coords.latitude, pos.coords.longitude);
          },
          (err) => {
            console.warn("[Telemetry] Heartbeat ping warning:", err.message);
          },
          { enableHighAccuracy: true, timeout: 8000 }
        );
      }, MIN_SERVER_PUSH_INTERVAL_MS);
    } else {
      setGpsError("Geolocation is not supported by your mobile browser.");
    }

    return () => {
      if (watchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
      if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
      }
    };
  }, [isOnline, activeDelivery?.id]);

  // Fetch unassigned available deliveries for online drivers
  const fetchAvailableJobs = async () => {
    try {
      setLoadingAvailable(true);
      const res = await deliveryApi.getAvailable();
      if (res.data?.status === "success" && Array.isArray(res.data?.data)) {
        setAvailableJobs(res.data.data);
      }
    } catch (error) {
      console.error("Failed to load available deliveries pool:", error);
    } finally {
      setLoadingAvailable(false);
    }
  };

  // Claim/Accept an available delivery job
  const handleClaimDelivery = async (deliveryId: string) => {
    setClaimingId(deliveryId);
    try {
      const res = await deliveryApi.claim(deliveryId);
      if (res.data?.status === "success") {
        toast.success("🎉 Delivery accepted! Loading route navigation...");
        if (driverProfile?.id) {
          await fetchDeliveries(driverProfile.id);
        }
        await fetchAvailableJobs();
      }
    } catch (error: any) {
      console.error("Failed to claim delivery:", error);
      toast.error(error.response?.data?.message || "Failed to accept delivery.");
    } finally {
      setClaimingId(null);
    }
  };

  // Poll available jobs when online and without active delivery
  useEffect(() => {
    if (isOnline && !activeDelivery) {
      fetchAvailableJobs();
      const interval = setInterval(fetchAvailableJobs, 6000);
      return () => clearInterval(interval);
    }
  }, [isOnline, activeDelivery]);

  // 3. Complete Profile Setup submission
  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileForm.licenseNumber.trim()) {
      toast.error("License number is required.");
      return;
    }
    setSubmittingProfile(true);
    try {
      const res = await driverApi.createProfile(profileForm);
      if (res.data?.status === "success") {
        toast.success("Driver profile successfully created!");
        loadDriverProfile();
      }
    } catch (error) {
      console.error("Profile creation error:", error);
      toast.error("Failed to save driver profile details.");
    } finally {
      setSubmittingProfile(false);
    }
  };

  // 4. Toggle online status with browser GPS coordinate capture
  const handleToggleOnline = () => {
    if (activeDelivery && isOnline) {
      toast.error("Security Enforcement: You cannot go offline while assigned to an active delivery. Location is monitored by dispatch.");
      return;
    }
    setTogglingOnline(true);
    const nextStatus = !isOnline;

    if (nextStatus) {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          async (position) => {
            await submitStatusToggle(nextStatus, position.coords.latitude, position.coords.longitude);
          },
          async (err) => {
            console.warn("Geolocation failed, falling back to Lagos coordinates.", err);
            await submitStatusToggle(nextStatus, 6.5244, 3.3792);
          }
        );
      } else {
        submitStatusToggle(nextStatus, 6.5244, 3.3792);
      }
    } else {
      submitStatusToggle(nextStatus);
    }
  };

  const submitStatusToggle = async (online: boolean, lat?: number, lng?: number) => {
    try {
      const res = await driverApi.toggleOnlineStatus({
        isOnline: online,
        latitude: lat,
        longitude: lng,
      });

      if (res.data?.status === "success") {
        setIsOnline(online);
        toast.success(`You are now ${online ? "Online (broadcasting location)" : "Offline"}`);
        loadDriverProfile();
      }
    } catch (error) {
      console.error("Failed to toggle online queue:", error);
      toast.error("Failed to toggle active queue status.");
    } finally {
      setTogglingOnline(false);
    }
  };

  // File to base64 converter helper for cargo photo
  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Cargo photo file size must be less than 5MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoBase64(reader.result as string);
    };
    reader.readAsDataURL(file);
  };


  // 5. Update Delivery Status
  const handleStatusChange = async (nextStatus: "PICKED_UP" | "IN_TRANSIT" | "DELIVERED") => {
    if (!activeDelivery) return;

    // If attempting to complete delivery, trigger Proof of Delivery (POD) modal
    if (nextStatus === "DELIVERED") {
      setShowPodModal(true);
      return;
    }

    setUpdatingStatus(true);
    try {
      const payload: any = { status: nextStatus };
      const res = await deliveryApi.updateStatus(activeDelivery.id, payload);
      if (res.data?.status === "success") {
        toast.success(`Shipment advanced to: ${nextStatus}!`);
        if (driverProfile?.id) {
          fetchDeliveries(driverProfile.id);
        }
      }
    } catch (error: any) {
      console.error("Status transition failed:", error);
      const errMsg = error.response?.data?.message || "Failed to update shipment status.";
      toast.error(errMsg);
    } finally {
      setUpdatingStatus(false);
    }
  };

  // 6. Complete Delivery with Verified POD (Cloudinary CDN Upload + OTP)
  const handlePODSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDelivery) return;

    if (!otpInput.trim() || otpInput.length !== 6) {
      toast.error("Please enter the recipient's 6-digit confirmation OTP.");
      return;
    }

    if (!signatureBase64) {
      toast.error("Recipient digital signature is required on the canvas.");
      return;
    }

    setUploadingPod(true);
    try {
      // Step A: Upload photos/signatures to Cloudinary CDN (or local disk fallback)
      let podPhotoUrl: string | undefined;
      let podSignatureUrl: string | undefined;

      const uploadRes = await deliveryApi.uploadPOD({
        photoBase64: photoBase64 || undefined,
        signatureBase64: signatureBase64 || undefined,
      });

      if (uploadRes.data?.status === "success") {
        podPhotoUrl = uploadRes.data.data?.proofOfDeliveryPhotoUrl;
        podSignatureUrl = uploadRes.data.data?.signaturePhotoUrl;
      }

      // Step B: Submit delivery completion payload
      const payload = {
        status: "DELIVERED",
        deliveryOtp: otpInput,
        actualDropoffLatitude: driverProfile?.lastLatitude || 6.5182,
        actualDropoffLongitude: driverProfile?.lastLongitude || 3.3769,
        proofOfDeliveryPhotoUrl: podPhotoUrl,
        signaturePhotoUrl: podSignatureUrl,
      };

      const res = await deliveryApi.updateStatus(activeDelivery.id, payload);
      if (res.data?.status === "success") {
        toast.success("🎉 Delivery completed! Proof of Delivery & Signature verified.");
        setShowPodModal(false);
        setOtpInput("");
        setSignatureBase64(null);
        setPhotoBase64(null);
        if (driverProfile?.id) {
          fetchDeliveries(driverProfile.id);
        }
      }
    } catch (error: any) {
      console.error("POD handoff submission error:", error);
      toast.error(error.response?.data?.message || "Failed to complete delivery handoff.");
    } finally {
      setUploadingPod(false);
    }
  };


  // Handle Logout
  const handleLogout = async () => {
    if (loggingOut) return;
    if (activeDelivery) {
      toast.error("Security Enforcement: You cannot log out while assigned to an active delivery. Please complete delivery or contact dispatch.");
      return;
    }

    setLoggingOut(true);
    try {
      await driverApi.toggleOnlineStatus({ isOnline: false });
    } catch (error) {
      console.warn("Could not set offline status before logout:", error);
    } finally {
      logout();
      toast.success("Driver logged out.");
      navigate("/login");
    }
  };

  // Screen Loader
  if (!isProfileLoaded) {
    return (
      <div className="min-h-screen bg-[#0B1326] flex items-center justify-center text-primary font-bold">
        <Icon icon="lucide:loader-2" className="animate-spin text-[32px]" />
      </div>
    );
  }

  // SCREEN A: Driver has no registered profile
  if (!driverProfile) {
    return (
      <div
        className="min-h-screen w-full bg-slate-50 text-slate-900 dark:bg-[#0B1326] dark:text-slate-100 flex flex-col items-center justify-center p-gutter relative overflow-x-hidden transition-colors duration-200"
      >
        <main className="w-full max-w-[440px] bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 rounded-2xl p-6 md:p-8 space-y-6 z-10 shadow-xl">
          <div className="text-center">
            <Icon icon="solar:delivery-bold-duotone" className="text-[48px] text-teal-600 dark:text-teal-400 mx-auto" />
            <h1 className="font-headline-md text-headline-md text-slate-900 dark:text-white mt-2">Driver Onboarding</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Complete your fleet registry details to unlock the dispatch queue.
            </p>
          </div>

          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="font-label-md text-label-md text-slate-700 dark:text-slate-300 block font-semibold text-xs" htmlFor="vehicleType">
                VEHICLE TYPE
              </label>
              <select
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-4 py-3 font-body-md focus:border-teal-500 outline-none transition-all text-slate-900 dark:text-slate-100 text-xs"
                id="vehicleType"
                value={profileForm.vehicleType}
                onChange={(e) => setProfileForm((p) => ({ ...p, vehicleType: e.target.value }))}
              >
                <option value="BIKE">Motorbike / Courier Bike</option>
                <option value="CAR">Courier Sedan / Car</option>
                <option value="VAN">Light Cargo Van</option>
                <option value="TRUCK">Heavy Freight Truck</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-label-md text-label-md text-slate-700 dark:text-slate-300 block font-semibold text-xs" htmlFor="licenseNumber">
                DRIVERS LICENSE NUMBER
              </label>
              <input
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-4 py-3 font-body-md focus:border-teal-500 outline-none transition-all text-slate-900 dark:text-slate-100 font-mono text-sm"
                id="licenseNumber"
                placeholder="DL-XXXXXXXXX"
                value={profileForm.licenseNumber}
                onChange={(e) => setProfileForm((p) => ({ ...p, licenseNumber: e.target.value }))}
                required
                type="text"
              />
            </div>

            <button
              disabled={submittingProfile}
              className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md border border-teal-700 disabled:opacity-50"
              type="submit"
            >
              {submittingProfile && <Icon icon="lucide:loader-2" className="animate-spin text-lg" />}
              <span>Save Profile</span>
            </button>
          </form>

          <button
            disabled={loggingOut}
            onClick={handleLogout}
            className="w-full text-center text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:underline disabled:opacity-50 transition-colors"
          >
            {loggingOut ? "Logging out..." : "Logout"}
          </button>
        </main>
      </div>
    );
  }

  // SCREEN B: Driver profile exists but is pending Super Admin verification
  if (!driverProfile.isVerified) {
    return (
      <div
        className="min-h-screen w-full bg-slate-50 text-slate-900 dark:bg-[#0B1326] dark:text-slate-100 flex flex-col items-center justify-center p-gutter relative overflow-x-hidden transition-colors duration-200"
      >
        <main className="w-full max-w-[440px] bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 rounded-2xl p-6 md:p-8 text-center space-y-6 z-10 shadow-xl">
          <Icon icon="solar:lock-password-unlocked-bold-duotone" className="text-[64px] text-amber-500 animate-pulse mx-auto" />
          <div className="space-y-2">
            <h1 className="font-headline-md text-headline-md text-slate-900 dark:text-white">Registration Pending</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Your driver profile has been successfully saved, but requires verification from your company administrator.
            </p>
          </div>
          <div className="bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/20 p-3.5 rounded-xl text-[11px] text-amber-900 dark:text-amber-300 text-left space-y-1">
            <p><strong>License:</strong> {driverProfile.licenseNumber}</p>
            <p><strong>Vehicle:</strong> {driverProfile.vehicleType}</p>
          </div>
          <button
            disabled={loggingOut}
            onClick={handleLogout}
            className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:border-slate-700 dark:hover:bg-slate-700 dark:text-slate-200 py-3 rounded-xl text-xs font-semibold disabled:opacity-50 transition-all cursor-pointer"
          >
            {loggingOut ? "Logging out..." : "Logout & Exit"}
          </button>
        </main>
      </div>
    );
  }

  // SCREEN C: Verified Driver Console
  return (
    <div
      className="min-h-screen w-full bg-slate-50 text-slate-900 dark:bg-[#0B1326] dark:text-on-surface flex flex-col font-body-md relative overflow-x-hidden transition-colors duration-200"
    >
      {/* Driver Header */}
      <header className="glass-panel border-b border-slate-200 dark:border-white/10 px-6 py-4 flex items-center justify-between z-20">
        <LogistelLogo
          size="md"
          title="Logistel Express"
          subtext="Driver Portal"
          titleClassName="text-primary"
        />

        <div className="flex items-center gap-3">
          <ThemeToggle variant="compact" />

          <button
            disabled={loggingOut}
            onClick={handleLogout}
            className="flex items-center gap-1.5 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 dark:bg-slate-800/80 dark:border-white/10 dark:text-slate-200 dark:hover:bg-error/20 dark:hover:text-error transition-all py-1.5 px-3 rounded-lg text-xs font-semibold disabled:opacity-50"
          >
            <Icon icon="solar:logout-2-bold" className="text-[16px]" />
            {loggingOut ? "Logging out..." : "Logout"}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-grow max-w-[800px] w-full mx-auto px-4 py-6 space-y-6 z-10">

        {/* Driver Status Panel */}
        <div className="glass-panel border-slate-200 dark:border-white/5 bg-white/80 dark:bg-slate-900/50 p-4 rounded-2xl flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <span
              className={`w-3.5 h-3.5 rounded-full border border-white/10 ${isOnline ? "bg-emerald-500 shadow-[0_0_8px_#10B981]" : "bg-slate-300 dark:bg-on-surface-variant/20"
                }`}
            ></span>
            <div>
              <span className="text-[10px] text-slate-500 dark:text-on-surface-variant uppercase tracking-wider font-bold block">Duty Status</span>
              <span className="font-semibold text-sm text-slate-900 dark:text-white">
                {activeDelivery
                  ? "On Active Cargo Dispatch (Telemetry Enforced)"
                  : isOnline
                    ? "Active & Online (Matching Routes)"
                    : "Off Duty / Offline"}
              </span>
            </div>
          </div>

          <button
            onClick={handleToggleOnline}
            disabled={togglingOnline || Boolean(activeDelivery)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${activeDelivery
              ? "bg-teal-50 text-teal-800 border border-teal-200 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/40 cursor-not-allowed"
              : isOnline
                ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-500/30 dark:text-rose-300 cursor-pointer shadow-sm"
                : "bg-teal-600 hover:bg-teal-700 text-white shadow-md border border-teal-700 cursor-pointer"
              }`}
          >
            {togglingOnline ? (
              <Icon icon="lucide:loader-2" className="animate-spin text-[16px]" />
            ) : activeDelivery ? (
              <span className="flex items-center gap-1.5">
                <Icon icon="solar:lock-bold" className="text-xs" />
                <span>GPS Enforced</span>
              </span>
            ) : isOnline ? (
              "Go Offline"
            ) : (
              "Go Online"
            )}
          </button>
        </div>

        {/* Cargo Transit Telemetry Notice */}
        {activeDelivery && (
          <div className="bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-500/30 p-4 rounded-2xl flex items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="w-2.5 h-2.5 rounded-full bg-teal-500 animate-ping shrink-0"></span>
              <div>
                <h4 className="text-xs font-bold text-teal-900 dark:text-teal-300 uppercase tracking-wide flex items-center gap-1.5">
                  <Icon icon="solar:shield-check-bold" className="text-sm text-teal-700 dark:text-teal-400" />
                  Cargo Transit Security Telemetry Active
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Your device is automatically streaming real-time GPS telemetry to the admin dispatch radar. No manual broadcast needed.
                </p>
              </div>
            </div>
            <div className="hidden sm:flex flex-col items-end shrink-0 font-mono text-[10px]">
              <span className="text-teal-800 dark:text-teal-300 font-bold bg-teal-100 dark:bg-teal-500/20 px-2 py-0.5 rounded border border-teal-200 dark:border-teal-500/30">
                10s AUTO-STREAM
              </span>
            </div>
          </div>
        )}

        {/* FUEL & TELEMATICS CONSOLE */}
        <div className="glass-panel border border-slate-200 dark:border-white/5 p-5 rounded-2xl space-y-4 bg-white/80 dark:bg-slate-900/60 relative overflow-hidden shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/5 pb-3">
            <div className="flex items-center space-x-2">
              <span className="text-xl">⛽</span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>Vehicle Fuel & Telematics</span>
                  {fuelLevel <= 20 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-red-500/20 text-red-500 border border-red-500/30 animate-pulse">
                      🚨 LOW FUEL ALERT
                    </span>
                  )}
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Lagos Petrol Benchmark: <strong className="text-amber-800 dark:text-amber-400 font-bold">₦1,205/Liter</strong>
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={handleRequestVoucher}
                disabled={requestingVoucher}
                className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 dark:text-amber-300 dark:border-amber-500/30 text-xs font-bold transition-all shadow-sm"
              >
                {requestingVoucher ? "Requesting..." : "⛽ Request Voucher"}
              </button>
              <button
                onClick={() => setShowRefuelModal(true)}
                className="px-3 py-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-950 border border-emerald-300 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 dark:text-emerald-300 dark:border-emerald-500/30 text-xs font-bold transition-all shadow-sm"
              >
                🔧 Log Top-Up
              </button>
            </div>
          </div>

          {/* Visual Tank Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold">
              <span className="text-slate-600 dark:text-slate-300">Current Tank Level</span>
              <span className={fuelLevel <= 20 ? "text-rose-600 dark:text-red-400 font-bold font-mono" : "text-emerald-700 dark:text-emerald-400 font-bold font-mono"}>
                {fuelLevel}% {fuelLevel <= 20 ? "(Refuel Needed)" : "(Optimal)"}
              </span>
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-950 rounded-full h-3 p-0.5 border border-slate-200 dark:border-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-500 ${fuelLevel <= 20 ? "bg-red-500 shadow-[0_0_10px_#EF4444]" : fuelLevel <= 50 ? "bg-amber-500" : "bg-emerald-500 shadow-[0_0_8px_#10B981]"
                  }`}
                style={{ width: `${fuelLevel}%` }}
              ></div>
            </div>
          </div>
        </div>

        {/* GAS STATION TOP-UP MODAL */}
        {showRefuelModal && (
          <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-md rounded-2xl p-6 space-y-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                  <span>⛽ Log Gas Station Refuel</span>
                </h3>
                <button
                  onClick={() => setShowRefuelModal(false)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white text-lg font-bold"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCompleteRefuel} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-700 dark:text-slate-300 font-semibold block">LITERS PUMPED</label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="50"
                    value={refuelLiters}
                    onChange={(e) => setRefuelLiters(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-white font-mono text-base focus:border-amber-500 outline-none"
                    required
                  />
                </div>

                <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-1 text-slate-700 dark:text-slate-300">
                  <div className="flex justify-between">
                    <span>Lagos Petrol Rate:</span>
                    <span className="font-mono text-amber-800 dark:text-amber-400 font-bold">₦1,205 / Liter</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-slate-900 dark:text-white pt-1 border-t border-slate-200 dark:border-slate-800">
                    <span>Total Refuel Cost:</span>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      ₦{((parseFloat(refuelLiters) || 0) * 1205).toLocaleString()}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md transition-all text-sm cursor-pointer"
                >
                  Submit Top-Up & Reset Tank (100%)
                </button>
              </form>
            </div>
          </div>
        )}


        {/* ACTIVE TASK PANEL */}
        {loadingJob ? (
          <div className="glass-panel border-white/5 p-8 rounded-2xl flex justify-center text-primary">
            <Icon icon="lucide:loader-2" className="animate-spin text-[24px]" />
          </div>
        ) : activeDelivery ? (
          <div className="space-y-4">
            <div className="glass-panel border-slate-200 dark:border-white/5 bg-white/80 dark:bg-slate-900/50 p-6 rounded-2xl space-y-6 shadow-sm">

              {/* Task Header */}
              <div className="flex justify-between items-start border-b border-slate-200 dark:border-white/5 pb-4">
                <div>
                  <span className="text-[9px] bg-teal-50 dark:bg-secondary/10 border border-teal-200 dark:border-secondary/20 text-teal-800 dark:text-secondary font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                    ACTIVE ROUTE IN PROGRESS
                  </span>
                  <h2 className="font-headline-md text-headline-md mt-1.5 text-slate-900 dark:text-white">
                    Deliver to {activeDelivery.recipientName}
                  </h2>
                </div>
                <span className="text-xs font-bold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-500/15 border border-teal-200 dark:border-teal-500/20 px-3 py-1 rounded-full uppercase tracking-wider">
                  {activeDelivery.status}
                </span>
              </div>

              {/* Addresses details & Direct GPS Navigation */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {/* 1. PICKUP WAREHOUSE */}
                <div className={`p-4 rounded-xl border transition-all ${activeDelivery.status === "ASSIGNED"
                  ? "bg-cyan-50 dark:bg-cyan-500/10 border-cyan-300 dark:border-cyan-500/40 text-slate-900 dark:text-white shadow-sm"
                  : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                  }`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-cyan-700 dark:text-cyan-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-cyan-500"></span>
                      1. PICKUP WAREHOUSE
                    </span>
                    {activeDelivery.status === "ASSIGNED" && (
                      <span className="text-[9px] px-2 py-0.5 rounded-full font-extrabold bg-cyan-100 text-cyan-900 border border-cyan-300 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/30 animate-pulse">
                        CURRENT TARGET
                      </span>
                    )}
                  </div>
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 mt-2">{activeDelivery.pickupAddress}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Contact: {activeDelivery.senderPhone || "Warehouse Dispatch"}</p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${activeDelivery.pickupLatitude},${activeDelivery.pickupLongitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-600 hover:bg-cyan-700 text-white flex items-center gap-1.5 shadow transition-all cursor-pointer"
                    >
                      <Icon icon="solar:routing-bold" className="text-sm" />
                      <span>GPS to Pickup</span>
                    </a>
                    {activeDelivery.senderPhone && (
                      <a
                        href={`tel:${activeDelivery.senderPhone}`}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition-all"
                      >
                        <Icon icon="solar:phone-calling-bold" className="text-xs text-emerald-600 dark:text-emerald-400" />
                        <span>Call Pickup</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* 2. DROPOFF DESTINATION */}
                <div className={`p-4 rounded-xl border transition-all ${activeDelivery.status === "IN_TRANSIT" || activeDelivery.status === "PICKED_UP"
                  ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40 text-slate-900 dark:text-white shadow-sm"
                  : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                  }`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-emerald-800 dark:text-emerald-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      2. DROPOFF DESTINATION
                    </span>
                    {(activeDelivery.status === "IN_TRANSIT" || activeDelivery.status === "PICKED_UP") && (
                      <span className="text-[9px] px-2 py-0.5 rounded-full font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30 animate-pulse">
                        CURRENT TARGET
                      </span>
                    )}
                  </div>
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 mt-2">{activeDelivery.dropoffAddress}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Recipient: {activeDelivery.recipientName} ({activeDelivery.recipientPhone})</p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${activeDelivery.dropoffLatitude},${activeDelivery.dropoffLongitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 shadow transition-all cursor-pointer"
                    >
                      <Icon icon="solar:routing-bold" className="text-sm" />
                      <span>GPS to Dropoff</span>
                    </a>
                    {activeDelivery.recipientPhone && (
                      <a
                        href={`tel:${activeDelivery.recipientPhone}`}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition-all"
                      >
                        <Icon icon="solar:phone-calling-bold" className="text-xs text-emerald-600 dark:text-emerald-400" />
                        <span>Call Recipient</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* ─── Custom In-App Turn-by-Turn Navigation Cockpit ─── */}
              <div className="bg-slate-50 dark:bg-gradient-to-r dark:from-slate-900 dark:via-slate-900/90 dark:to-teal-950/40 border border-teal-200 dark:border-teal-500/30 rounded-2xl p-4 shadow-sm flex flex-col gap-3 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-48 h-48 bg-teal-500/5 rounded-full blur-2xl pointer-events-none" />

                {/* Target Toggle Tabs (Dropoff vs Pickup) */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/5 pb-2.5 z-10">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Navigate To:</span>
                    <div className="flex bg-slate-200 dark:bg-slate-950/80 p-0.5 rounded-xl border border-slate-300 dark:border-white/10 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setNavTarget("dropoff");
                          setCurrentStepIndex(0);
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${navTarget === "dropoff"
                          ? "bg-teal-600 text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          }`}
                      >
                        <Icon icon="solar:flag-2-bold" />
                        <span>Customer Dropoff (Yaba)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNavTarget("pickup");
                          setCurrentStepIndex(0);
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${navTarget === "pickup"
                          ? "bg-teal-600 text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          }`}
                      >
                        <Icon icon="solar:box-minimalistic-bold" />
                        <span>Pickup Hub (Surulere)</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 z-10">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-teal-100 text-teal-800 border border-teal-200 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/40 flex items-center justify-center text-2xl shadow-inner shrink-0">
                      <Icon icon={navTarget === "dropoff" ? "solar:flag-2-bold" : "solar:box-minimalistic-bold-duotone"} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase tracking-widest font-extrabold px-2 py-0.5 rounded bg-teal-100 text-teal-800 border border-teal-200 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/30">
                          {navTarget === "dropoff" ? "Target: Customer Dropoff" : "Target: Pickup Hub"}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {distanceKm ? `${distanceKm} km` : "Routing..."} • {durationRange ? `~${durationRange}` : durationMins ? `~${durationMins} mins` : "Calculating ETA..."}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1 truncate max-w-sm sm:max-w-md">
                        {navTarget === "dropoff" ? activeDelivery.dropoffAddress : activeDelivery.pickupAddress}
                      </h3>
                    </div>
                  </div>

                  {/* Primary Action Button: Launch In-App Navigator (Solid Enterprise Button) */}
                  <div className="flex items-center gap-2 z-10 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        if (!isNavigatingInApp) {
                          setCurrentStepIndex(0);
                          lastSpokenStepRef.current = -1;
                          setIsNavigatingInApp(true);
                        } else {
                          setIsNavigatingInApp(false);
                          setCurrentStepIndex(0);
                          setLiveMetersToTurn(null);
                        }
                      }}
                      className={`flex-1 sm:flex-initial px-5 py-3 rounded-xl font-bold text-xs shadow-md flex items-center justify-center gap-2.5 transition-all cursor-pointer active:scale-95 border ${isNavigatingInApp
                        ? "bg-amber-600 hover:bg-amber-700 text-white border-amber-700"
                        : "bg-teal-600 hover:bg-teal-700 text-white border-teal-700"
                        }`}
                    >
                      <Icon icon={isNavigatingInApp ? "solar:close-circle-bold" : "solar:compass-bold"} className="text-lg" />
                      <span>{isNavigatingInApp ? "Exit Navigator HUD" : "Start In-App Navigation"}</span>
                    </button>

                    {/* Secondary Fallback to External Maps */}
                    <button
                      type="button"
                      onClick={() => launchSmartNavigation("smart")}
                      title="Emergency Backup: Open Google/Apple Maps"
                      className="px-3 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700 text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Icon icon="solar:map-point-wave-bold" className="text-base text-cyan-600 dark:text-cyan-400" />
                      <span className="hidden sm:inline">External Maps</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* ─── LIVE PHONE GPS STATUS & DIAGNOSTICS BAR ─── */}
              <div className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs transition-all ${liveCoords
                ? "bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300"
                : gpsError
                  ? "bg-rose-50 text-rose-900 border-rose-200 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300"
                  : "bg-amber-50 text-amber-950 border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300"
                }`}>
                <div className="flex items-center gap-2.5">
                  <div className={`w-2.5 h-2.5 rounded-full ${liveCoords ? "bg-emerald-500 animate-pulse" : "bg-amber-500 animate-ping"
                    }`} />
                  <div>
                    <div className="font-bold flex items-center gap-2">
                      <span>
                        {liveCoords
                          ? `Live Phone GPS Locked (${liveCoords.lat.toFixed(4)}° N, ${liveCoords.lng.toFixed(4)}° E)`
                          : gpsError
                            ? gpsError
                            : "Connecting to Phone GPS (Mende)..."}
                      </span>
                      {gpsAccuracy && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                          ±{gpsAccuracy}m precision
                        </span>
                      )}
                    </div>
                    {!liveCoords && !gpsError && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Please ensure Location Services are allowed in your mobile browser.
                      </p>
                    )}
                  </div>
                </div>

                {!liveCoords && (
                  <button
                    type="button"
                    onClick={requestGpsFix}
                    disabled={requestingGps}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 shadow transition-all cursor-pointer border border-amber-700"
                  >
                    <Icon icon={requestingGps ? "lucide:loader-2" : "solar:gps-bold"} className={requestingGps ? "animate-spin text-sm" : "text-sm"} />
                    <span>{requestingGps ? "Connecting GPS..." : "📡 Connect My Phone GPS"}</span>
                  </button>
                )}
              </div>

              {/* ─── LIVE MAP WITH IN-APP TURN-BY-TURN HUD ─── */}
              <div className={`rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 relative z-0 shadow-lg transition-all ${isNavigatingInApp ? "h-[450px] ring-2 ring-teal-500/40" : "h-[300px]"
                }`}>
                {/* IN-APP TURN MANEUVER BANNER (When Navigating) */}
                {isNavigatingInApp && steps.length > 0 && steps[currentStepIndex] && (
                  <div className="absolute top-3 left-3 right-3 z-[1000] bg-slate-950/95 backdrop-blur-md border border-teal-500/50 rounded-xl p-3.5 shadow-2xl flex items-center justify-between gap-3 text-slate-100">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-teal-500 text-slate-950 flex items-center justify-center text-xl shrink-0 font-extrabold shadow">
                        {steps[currentStepIndex].modifier?.includes("left") ? (
                          <Icon icon="solar:round-arrow-left-bold" />
                        ) : steps[currentStepIndex].modifier?.includes("right") ? (
                          <Icon icon="solar:round-arrow-right-bold" />
                        ) : steps[currentStepIndex].maneuverType === "arrive" ? (
                          <Icon icon="solar:flag-2-bold" />
                        ) : (
                          <Icon icon="solar:round-arrow-up-bold" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-mono font-bold text-teal-300 bg-teal-500/20 px-2 py-0.5 rounded border border-teal-500/30">
                            In {liveMetersToTurn !== null ? `${liveMetersToTurn}m` : steps[currentStepIndex].distanceMeters > 0 ? `${steps[currentStepIndex].distanceMeters}m` : "Ahead"}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            Turn {currentStepIndex + 1} of {steps.length}
                          </span>
                          <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20 font-mono">
                            🏁 Trip Total: {distanceKm ? `${distanceKm} km` : "6 km"} • {durationRange ? `~${durationRange}` : durationMins ? `~${durationMins} mins` : "14 mins"}
                          </span>
                        </div>
                        <p className="font-bold text-xs sm:text-sm text-white truncate mt-0.5">
                          {steps[currentStepIndex].instruction}
                        </p>
                      </div>
                    </div>

                    {/* Audio Mute & Exit Navigation Controls */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={toggleMute}
                        title={isMuted ? "Unmute Voice Guidance" : "Mute Voice Guidance"}
                        className={`p-2 rounded-lg border transition-all cursor-pointer ${isMuted
                          ? "bg-red-500/20 text-red-400 border-red-500/30"
                          : "bg-teal-500/20 text-teal-300 border-teal-500/30"
                          }`}
                      >
                        <Icon icon={isMuted ? "solar:volume-cross-bold" : "solar:volume-loud-bold"} className="text-base" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsNavigatingInApp(false);
                          setCurrentStepIndex(0);
                          setLiveMetersToTurn(null);
                        }}
                        title="Close Navigator HUD"
                        className="p-2 rounded-lg bg-slate-800/80 hover:bg-red-500/20 text-slate-400 hover:text-red-400 border border-slate-700 hover:border-red-500/30 text-xs transition-all cursor-pointer"
                      >
                        <Icon icon="solar:close-circle-bold" className="text-sm" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Satellite / Street Map Toggle & Wake Lock Badge */}
                <div className="absolute bottom-3 right-3 z-[1000] flex items-center gap-2">
                  {isWakeLocked && (
                    <span className="bg-slate-950/80 backdrop-blur-md border border-emerald-500/30 text-emerald-300 px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1 shadow">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Screen Awake
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setMapLayerType((t) => (t === "streets" ? "satellite" : "streets"))}
                    className="bg-slate-950/85 backdrop-blur-md border border-white/20 hover:border-teal-400 text-slate-200 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow flex items-center gap-1.5 cursor-pointer"
                  >
                    <Icon icon={mapLayerType === "streets" ? "solar:satellite-bold" : "solar:map-bold"} className="text-sm text-teal-400" />
                    <span>{mapLayerType === "streets" ? "Satellite" : "Street Map"}</span>
                  </button>
                </div>

                <MapContainer
                  center={[
                    (activeDelivery.pickupLatitude + activeDelivery.dropoffLatitude) / 2,
                    (activeDelivery.pickupLongitude + activeDelivery.dropoffLongitude) / 2,
                  ]}
                  zoom={13}
                  style={{ height: "100%", width: "100%" }}
                  zoomControl={false}
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url={
                      mapLayerType === "satellite"
                        ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                        : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    }
                  />

                  {/* Auto-Camera Follow Driver (Street-level zoom 17 when Navigating, full route framing when idle) */}
                  <MapRecenter
                    lat={liveCoords?.lat || driverProfile?.lastLatitude || activeDelivery.pickupLatitude}
                    lng={liveCoords?.lng || driverProfile?.lastLongitude || activeDelivery.pickupLongitude}
                    isNavigating={isNavigatingInApp}
                    routeCoords={routeCoords}
                  />

                  {/* Pickup Pin */}
                  <Marker position={[activeDelivery.pickupLatitude, activeDelivery.pickupLongitude]} icon={pickupIcon}>
                    <Popup><div className="text-black text-xs font-bold">1. Pickup: {activeDelivery.pickupAddress}</div></Popup>
                  </Marker>

                  {/* Dropoff Pin */}
                  <Marker position={[activeDelivery.dropoffLatitude, activeDelivery.dropoffLongitude]} icon={dropoffIcon}>
                    <Popup><div className="text-black text-xs font-bold">2. Dropoff: {activeDelivery.dropoffAddress}</div></Popup>
                  </Marker>

                  {/* Driver Pin (Glides dynamically with Live GPS) */}
                  <Marker
                    position={[
                      liveCoords?.lat || driverProfile?.lastLatitude || activeDelivery.pickupLatitude,
                      liveCoords?.lng || driverProfile?.lastLongitude || activeDelivery.pickupLongitude,
                    ]}
                    icon={driverIcon}
                  >
                    <Popup><div className="text-black text-xs font-bold text-red-600">Your Live GPS Location</div></Popup>
                  </Marker>

                  {/* OSRM Real-Road Driveway Corridor */}
                  {routeCoords.length > 1 ? (
                    <>
                      {/* High-contrast casing outline */}
                      <Polyline
                        positions={routeCoords}
                        color="#0369a1"
                        weight={9}
                        opacity={0.8}
                      />
                      {/* Glowing vibrant driveway corridor */}
                      <Polyline
                        positions={routeCoords}
                        color="#00F2FE"
                        weight={5}
                        opacity={1}
                      />
                    </>
                  ) : (navOriginLat && navOriginLng && navDestLat && navDestLng ? (
                    <Polyline
                      positions={[
                        [navOriginLat, navOriginLng],
                        [navDestLat, navDestLng],
                      ]}
                      color="#00F2FE"
                      weight={4}
                      dashArray="6, 10"
                      opacity={0.7}
                    />
                  ) : null)}
                </MapContainer>
              </div>

              {/* Route status flow controls */}
              <div className="pt-2 border-t border-slate-200 dark:border-white/5 space-y-4">
                {activeDelivery.status === "ASSIGNED" && (
                  <button
                    disabled={updatingStatus}
                    onClick={() => handleStatusChange("PICKED_UP")}
                    className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md border border-teal-700 cursor-pointer disabled:opacity-50"
                  >
                    {updatingStatus && <Icon icon="lucide:loader-2" className="animate-spin text-[16px]" />}
                    Confirm Package Pickup
                  </button>
                )}

                {activeDelivery.status === "PICKED_UP" && (
                  <button
                    disabled={updatingStatus}
                    onClick={() => handleStatusChange("IN_TRANSIT")}
                    className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md border border-teal-700 cursor-pointer disabled:opacity-50"
                  >
                    {updatingStatus && <Icon icon="lucide:loader-2" className="animate-spin text-[16px]" />}
                    Depart to Route (In Transit)
                  </button>
                )}

                {activeDelivery.status === "IN_TRANSIT" && (() => {
                  const totalFare = Math.round(activeDelivery.estimatedPrice || 0);
                  const amountPaid = Math.round(activeDelivery.amountPaid || 0);
                  const balanceDue = Math.max(0, totalFare - amountPaid);
                  const isCredit = activeDelivery.paymentMode === "CORPORATE_CREDIT";
                  const balanceBlocked = !isCredit && balanceDue > 0;
                  const codGoods = Math.round(activeDelivery.codItemValue || 0);

                  const handleDriverCollect = async (method: "CASH" | "POS") => {
                    if (!balanceDue) return;
                    setCollectingBalance(true);
                    try {
                      await deliveryApi.recordPayment(activeDelivery.id, {
                        amount: balanceDue,
                        method,
                        notes: `Collected by driver on-site via ${method}`,
                      });
                      toast.success(`Recorded ₦${balanceDue.toLocaleString()} (${method}). Handover unlocked!`);
                      if (driverProfile?.id) {
                        await fetchDeliveries(driverProfile.id);
                      }
                    } catch (err: any) {
                      toast.error(err?.response?.data?.message || "Failed to record balance collection.");
                    } finally {
                      setCollectingBalance(false);
                    }
                  };

                  return (
                    <div className="space-y-3 bg-slate-50 dark:bg-surface-container-low p-4 rounded-xl border border-slate-200 dark:border-white/5">
                      {/* Nigerian Balance Gate Banner */}
                      {balanceBlocked ? (
                        <div className="rounded-xl border-2 border-amber-500/70 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 block">
                                ⚠️ DO NOT RELEASE CARGO — BALANCE DUE
                              </span>
                              <p className="text-xl font-black text-amber-950 dark:text-amber-100 mt-0.5">
                                ₦{balanceDue.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-amber-800 dark:text-amber-200/80">
                                Total Fare: ₦{totalFare.toLocaleString()} • Paid So Far: ₦{amountPaid.toLocaleString()}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => driverProfile?.id && fetchDeliveries(driverProfile.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-400/50 text-[10px] font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-100 cursor-pointer shrink-0"
                            >
                              Check Bank Alert
                            </button>
                          </div>

                          {companyBankDetails?.bankAccountNumber && (
                            <div className="rounded-lg bg-white/90 dark:bg-slate-950/80 border border-amber-300/60 dark:border-amber-700/50 p-2.5 text-[11px]">
                              <span className="text-[9px] uppercase font-bold text-slate-500 block">
                                Official Company Bank Transfer Account (Show Customer)
                              </span>
                              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                                {companyBankDetails.bankName} •{" "}
                                <span className="font-mono text-teal-700 dark:text-teal-300">
                                  {companyBankDetails.bankAccountNumber}
                                </span>
                              </p>
                              <p className="text-slate-600 dark:text-slate-400">{companyBankDetails.bankAccountName}</p>
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <button
                              type="button"
                              disabled={collectingBalance}
                              onClick={() => handleDriverCollect("CASH")}
                              className="py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {collectingBalance ? "Saving..." : `Collected Cash (₦${balanceDue.toLocaleString()})`}
                            </button>
                            <button
                              type="button"
                              disabled={collectingBalance}
                              onClick={() => handleDriverCollect("POS")}
                              className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {collectingBalance ? "Saving..." : `Collected POS (₦${balanceDue.toLocaleString()})`}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-700/40 px-3 py-2 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                          <Icon icon="solar:check-circle-bold" className="text-base shrink-0" />
                          <span>
                            {isCredit
                              ? "Corporate Credit Order — No fare collection required. Safe to collect OTP."
                              : "Fare Paid in Full — Safe to collect OTP & hand over cargo."}
                          </span>
                        </div>
                      )}

                      {codGoods > 0 && (
                        <div className="rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-700/40 px-3 py-2 text-[11px] font-bold text-sky-900 dark:text-sky-200">
                          📦 Vendor COD Goods Value to Collect Separately: ₦{codGoods.toLocaleString()}
                        </div>
                      )}

                      <div className="space-y-1">
                        <label className="text-[10px] text-teal-700 dark:text-teal-400 font-bold uppercase tracking-wider block" htmlFor="otp">
                          RECIPIENT CONFIRMATION OTP
                        </label>
                        <span className="text-[10px] text-slate-600 dark:text-slate-400 block pb-1">
                          Collect the 6-digit confirmation pin from the recipient to deliver packages.
                        </span>
                        <input
                          className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-4 py-2.5 font-mono text-center text-lg tracking-widest text-slate-900 dark:text-white font-bold focus:border-teal-600 outline-none transition-all disabled:opacity-50"
                          id="otp"
                          maxLength={6}
                          disabled={balanceBlocked}
                          onChange={(e) => setOtpInput(e.target.value)}
                          placeholder={balanceBlocked ? "CLEAR BALANCE FIRST" : "0 0 0 0 0 0"}
                          required
                          type="text"
                          value={otpInput}
                        />
                      </div>

                      <button
                        disabled={updatingStatus || balanceBlocked}
                        onClick={() => handleStatusChange("DELIVERED")}
                        className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md border border-teal-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {updatingStatus && <Icon icon="lucide:loader-2" className="animate-spin text-[16px]" />}
                        {balanceBlocked
                          ? `Clear ₦${balanceDue.toLocaleString()} Balance to Unlock Handover`
                          : "Submit OTP & Complete Delivery"}
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        ) : isOnline ? (
          /* ONLINE: SHOW AVAILABLE DELIVERIES OR RADAR */
          availableJobs.length > 0 ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-500 animate-ping" />
                  <h2 className="font-headline-md text-headline-md text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Available Dispatches Near You</span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 font-mono">
                      {availableJobs.length} Ready
                    </span>
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={fetchAvailableJobs}
                  disabled={loadingAvailable}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:border-white/10 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Icon icon="solar:restart-bold" className={`text-sm ${loadingAvailable ? "animate-spin" : ""}`} />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {availableJobs.map((job) => (
                  <div
                    key={job.id}
                    className="glass-panel border border-slate-200 dark:border-white/10 hover:border-teal-500/50 p-5 rounded-2xl bg-white/80 dark:bg-slate-900/80 shadow-md transition-all space-y-4 relative overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/5 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/30">
                          Order #{job.id.slice(0, 8)}
                        </span>
                        <span className="text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-200 dark:text-amber-400 dark:bg-amber-500/10 dark:border-amber-500/20 px-2 py-0.5 rounded uppercase tracking-wider">
                          Ready for Pickup
                        </span>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                        Recipient: <strong className="text-slate-900 dark:text-slate-200">{job.recipientName}</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {/* Pickup */}
                      <div className="bg-slate-50 dark:bg-slate-950/60 p-3 rounded-xl border border-slate-200 dark:border-white/5 space-y-1">
                        <span className="text-[10px] text-cyan-700 dark:text-cyan-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-cyan-500" />
                          Pickup Hub
                        </span>
                        <p className="font-semibold text-slate-900 dark:text-slate-200 truncate">{job.pickupAddress}</p>
                        {job.senderPhone && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Sender Contact: {job.senderPhone}</p>
                        )}
                      </div>

                      {/* Dropoff */}
                      <div className="bg-slate-50 dark:bg-slate-950/60 p-3 rounded-xl border border-slate-200 dark:border-white/5 space-y-1">
                        <span className="text-[10px] text-emerald-800 dark:text-emerald-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          Dropoff Destination
                        </span>
                        <p className="font-semibold text-slate-900 dark:text-slate-200 truncate">{job.dropoffAddress}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Recipient Phone: {job.recipientPhone}</p>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Icon icon="solar:box-minimalistic-bold" className="text-teal-600 dark:text-teal-400 text-sm" />
                        <span>Instant Dispatch Task</span>
                      </div>

                      <button
                        type="button"
                        disabled={claimingId === job.id}
                        onClick={() => handleClaimDelivery(job.id)}
                        className="px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-md border border-teal-700 flex items-center gap-2 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                      >
                        {claimingId === job.id ? (
                          <>
                            <Icon icon="lucide:loader-2" className="animate-spin text-sm" />
                            <span>Accepting Job...</span>
                          </>
                        ) : (
                          <>
                            <Icon icon="solar:check-circle-bold" className="text-base" />
                            <span>Accept Delivery ⚡</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* NO AVAILABLE DELIVERIES IN QUEUE - RADAR SCANNING */
            <div className="glass-panel border-slate-200 dark:border-white/5 p-10 text-center rounded-2xl space-y-4 bg-white/80 dark:bg-slate-900/40 shadow-sm">
              <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border border-teal-500/30 animate-ping" />
                <div className="w-12 h-12 rounded-full bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/40 flex items-center justify-center text-teal-600 dark:text-teal-400 text-2xl shadow-inner">
                  <Icon icon="solar:radar-2-bold" className="animate-spin" style={{ animationDuration: "4s" }} />
                </div>
              </div>
              <div className="space-y-1">
                <h2 className="font-headline-md text-headline-md text-slate-900 dark:text-white">Radar Active: Scanning for Orders</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-[360px] mx-auto">
                  You are live in the dispatch queue. When customers place new delivery orders, they will appear here instantly for you to accept.
                </p>
              </div>
              <button
                type="button"
                onClick={fetchAvailableJobs}
                disabled={loadingAvailable}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Icon icon="solar:restart-bold" className={`text-sm ${loadingAvailable ? "animate-spin" : ""}`} />
                <span>Refresh Dispatch Radar</span>
              </button>
            </div>
          )
        ) : (
          /* OFFLINE VIEW */
          <div className="glass-panel border-slate-200 dark:border-white/5 p-12 text-center rounded-2xl space-y-4 bg-white/80 dark:bg-slate-900/40 shadow-sm">
            <Icon icon="solar:shield-warning-bold-duotone" className="text-[48px] text-amber-500 mx-auto" />
            <div className="space-y-1">
              <h2 className="font-headline-md text-headline-md text-slate-900 dark:text-white">You are Currently Offline</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-[340px] mx-auto">
                Toggle the switch above to <strong>"Go Online"</strong> to connect to the fleet radar and start receiving cargo deliveries.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleOnline}
              disabled={togglingOnline}
              className="px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-md border border-teal-700 transition-all inline-flex items-center gap-2 cursor-pointer"
            >
              <Icon icon="solar:power-bold" className="text-sm" />
              <span>Go Online Now</span>
            </button>
          </div>
        )}

        {/* Past Job history */}
        <div className="glass-panel border-slate-200 dark:border-white/5 bg-white/80 dark:bg-slate-900/50 p-5 rounded-2xl space-y-4 shadow-sm">
          <h3 className="font-headline-md text-[15px] text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/5 pb-2">
            Recent Activity History
          </h3>
          <div className="space-y-3">
            {jobHistory.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 opacity-60 text-center py-4">
                No deliveries completed on this shift yet.
              </p>
            ) : (
              jobHistory.map((job: Delivery) => (

                <div key={job.id} className="flex justify-between items-center bg-slate-50 dark:bg-white/5 p-3 rounded-lg border border-slate-200 dark:border-white/5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">To: {job.recipientName}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{job.dropoffAddress}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${job.status === "DELIVERED"
                      ? "bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-green-500/10 dark:border-green-500/20 dark:text-green-500"
                      : "bg-rose-50 border border-rose-200 text-rose-800 dark:bg-error/10 dark:border-error/20 dark:text-error"
                      }`}
                  >
                    {job.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
        {/* PROOF OF DELIVERY (POD) & DIGITAL SIGNATURE MODAL */}
        {showPodModal && (
          <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <div className="glass-panel border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1326] p-6 rounded-2xl w-full max-w-lg space-y-5 shadow-2xl overflow-y-auto max-h-[90vh] text-slate-900 dark:text-white">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
                <div>
                  <h3 className="font-headline-md text-headline-md text-slate-900 dark:text-white flex items-center gap-2">
                    <Icon icon="solar:pen-bold" className="text-teal-600 dark:text-primary text-[20px]" />
                    Proof of Delivery (POD)
                  </h3>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-wider">
                    Cloudinary CDN Cloud Storage Enabled
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPodModal(false)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <Icon icon="solar:close-circle-bold" className="text-[20px]" />
                </button>
              </div>

              <form onSubmit={handlePODSubmit} className="space-y-4">
                {/* 1. Recipient Digital Signature Canvas */}
                <SignatureCanvas onSignatureChange={setSignatureBase64} />

                {/* 2. Delivery Cargo Photo Upload */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block uppercase tracking-wider">
                    CARGO DELIVERY PHOTO (OPTIONAL)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelect}
                    className="w-full text-xs text-slate-600 dark:text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-teal-50 file:text-teal-800 dark:file:bg-teal-500/20 dark:file:text-teal-300 hover:file:bg-teal-100 cursor-pointer"
                  />
                  {photoBase64 && (
                    <div className="mt-2 relative w-24 h-24 rounded-lg overflow-hidden border border-slate-300 dark:border-white/20">
                      <img src={photoBase64} alt="Cargo Preview" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotoBase64(null)}
                        className="absolute top-1 right-1 bg-rose-600 text-white p-0.5 rounded-full text-[10px]"
                      >
                        <Icon icon="solar:close-circle-bold" className="text-[12px]" />
                      </button>
                    </div>
                  )}
                </div>

                {/* 3. Recipient OTP Entry */}
                <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-white/5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block uppercase tracking-wider">
                    RECIPIENT CONFIRMATION OTP (6 DIGITS) *
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="Enter 6-digit PIN"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/[^0-9]/g, ""))}
                    required
                    className="w-full bg-slate-50 dark:bg-surface-container-lowest border border-teal-500/40 rounded-xl px-4 py-3 text-center text-lg font-mono font-bold tracking-[0.5em] text-teal-800 dark:text-teal-400 focus:border-teal-600 outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowPodModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={uploadingPod}
                    className="bg-teal-600 hover:bg-teal-700 text-white font-bold px-6 py-2.5 rounded-xl text-xs transition-all flex items-center gap-2 shadow-md border border-teal-700 cursor-pointer disabled:opacity-50"
                  >
                    {uploadingPod ? (
                      <>
                        <Icon icon="lucide:loader-2" className="animate-spin text-[16px]" />
                        Uploading POD to Cloud...
                      </>
                    ) : (
                      <>
                        <Icon icon="solar:verified-check-bold" className="text-[16px]" />
                        Verify & Complete Delivery
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

