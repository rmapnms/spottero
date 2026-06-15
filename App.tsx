import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Linking,
} from "react-native";
import Mapbox from "@rnmapbox/maps";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { Provider, Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import * as WebBrowser from "expo-web-browser";
import { makeRedirectUri } from "expo-auth-session";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { BottomNav } from "./src/components/BottomNav";
import { CarAvatar } from "./src/components/CarAvatar";
import { PremiumMarker } from "./src/components/PremiumMarker";

WebBrowser.maybeCompleteAuthSession();


Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});


const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? "";

Mapbox.setAccessToken(MAPBOX_TOKEN);

type Screen =
  | "market"
  | "active"
  | "list"
  | "handoffs"
  | "wallet"
  | "account"
  | "cars"
  | "history";

type CarSize = "small" | "medium" | "large";
type SpotStatus = "available" | "claimed" | "completed" | "expired";
type HandoffStatus = "claimed" | "arrived" | "completed" | "cancelled";

type Car = {
  id: string;
  user_id: string;
  make: string;
  model: string;
  year: string;
  size: CarSize;
  color: string | null;
  license_plate: string | null;
  is_active: boolean;
};

type VehicleMake = {
  id: string;
  name: string;
  nhtsa_make_id: number | null;
};

type VehicleModel = {
  id: string;
  make_id: string;
  name: string;
  nhtsa_model_id: number | null;
  vehicle_type: string | null;
  size: CarSize | null;
};

type Spot = {
  id: string;
  owner_id: string;
  lat: number;
  lng: number;
  address: string | null;
  size: CarSize;
  status: SpotStatus;
  payout_amount: number;
  claimed_by: string | null;
  created_at: string;
  updated_at: string | null;
  available_until: string | null;
  availability_minutes: number | null;
  owner_last_lat: number | null;
  owner_last_lng: number | null;
};

type Handoff = {
  id: string;
  spot_id: string;
  owner_id: string;
  driver_id: string;
  price: number;
  status: HandoffStatus;
  code: string;
  created_at: string;
  completed_at: string | null;
  driver_car_make: string | null;
  driver_car_model: string | null;
  driver_car_year: string | null;
  driver_car_color: string | null;
  driver_license_plate_masked: string | null;
  driver_last_lat: number | null;
  driver_last_lng: number | null;
  driver_last_moved_at: string | null;
  driver_eta_minutes: number | null;
  owner_timeout_warning: boolean | null;
};

type Rating = {
  id: string;
  handoff_id: string;
  from_user: string;
  to_user: string;
  rating: number;
  comment: string | null;
  created_at: string;
};


type TrustStats = {
  user_id: string;
  average_rating: number | null;
  ratings_count: number;
  spots_listed_count: number;
  spots_claimed_count: number;
};

type MapboxResult = {
  id: string;
  place_name: string;
  center: [number, number];
};

type Coordinate = {
  latitude: number;
  longitude: number;
};

const initialRegion = {
  latitude: 37.787,
  longitude: -122.43,
  latitudeDelta: 0.045,
  longitudeDelta: 0.045,
};

const sizeRank: Record<CarSize, number> = {
  small: 1,
  medium: 2,
  large: 3,
};


const CAR_YEARS = Array.from({ length: 31 }, (_, index) => String(new Date().getFullYear() - index));

const CAR_COLORS = [
  "Black",
  "White",
  "Silver",
  "Gray",
  "Blue",
  "Red",
  "Green",
  "Yellow",
  "Orange",
  "Brown",
  "Gold",
  "Other",
] as const;

const CAR_COLOR_HEX: Record<string, string> = {
  Black: "#111827",
  White: "#f9fafb",
  Silver: "#c0c0c0",
  Gray: "#6b7280",
  Blue: "#2563eb",
  Red: "#dc2626",
  Green: "#16a34a",
  Yellow: "#eab308",
  Orange: "#f97316",
  Brown: "#92400e",
  Gold: "#d4af37",
  Other: "#8b5cf6",
};

const MIN_AVAILABILITY_MINUTES = 1;
const MAX_AVAILABILITY_MINUTES = 30;
const OWNER_AWAY_THRESHOLD_KM = 0.15;
const CITY_SPEED_KMH = 24;
const DRIVER_STUCK_MINUTES = 7;
const DRIVER_MOVED_THRESHOLD_KM = 0.05;

function isCompatible(carSize: CarSize, spotSize: CarSize) {
  return sizeRank[carSize] <= sizeRank[spotSize];
}

function getPrice() {
  const hour = new Date().getHours();
  const isPeak = (hour >= 7 && hour <= 10) || (hour >= 16 && hour <= 19);
  return isPeak ? 5 : 2;
}

function createCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function clampAvailabilityMinutes(value: number) {
  if (Number.isNaN(value)) return 10;
  return Math.max(MIN_AVAILABILITY_MINUTES, Math.min(MAX_AVAILABILITY_MINUTES, value));
}

function maskLicensePlate(plate: string | null) {
  if (!plate) return "Not available";

  const clean = plate.replace(/\s+/g, "").toUpperCase();

  if (clean.length <= 2) return "••";
  if (clean.length <= 4) return `${clean.slice(0, 1)}••${clean.slice(-1)}`;

  return `${clean.slice(0, 2)}•••${clean.slice(-2)}`;
}

function getRemainingSeconds(availableUntil: string | null, now: number) {
  if (!availableUntil) return 0;
  return Math.max(0, Math.floor((Date.parse(availableUntil) - now) / 1000));
}

function formatCountdown(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function estimateDriveMinutes(distanceKmValue: number) {
  return Math.max(1, Math.ceil((distanceKmValue / CITY_SPEED_KMH) * 60));
}

function getColorHex(color: string | null | undefined) {
  if (!color) return CAR_COLOR_HEX.Gray;
  return CAR_COLOR_HEX[color] ?? CAR_COLOR_HEX.Gray;
}

function inferCarSizeFromModel(modelName: string): CarSize {
  const name = modelName.toLowerCase();

  const largeHints = [
    "suv",
    "truck",
    "pickup",
    "van",
    "range rover",
    "land cruiser",
    "rav4",
    "x3",
    "x5",
    "x7",
    "q5",
    "q7",
    "q8",
    "glc",
    "gle",
    "gls",
    "g-class",
    "tahoe",
    "suburban",
    "expedition",
    "explorer",
    "highlander",
    "pilot",
    "pathfinder",
    "wrangler",
    "cherokee",
    "cx-5",
    "cx-9",
    "tiguan",
    "touareg",
    "xc60",
    "xc90",
  ];

  const smallHints = [
    "yaris",
    "aygo",
    "fiesta",
    "ka",
    "polo",
    "up",
    "micra",
    "march",
    "jazz",
    "fit",
    "500",
    "mini",
    "smart",
    "i10",
    "i20",
    "picanto",
    "rio",
    "swift",
    "corsa",
    "clio",
    "208",
    "c1",
    "c2",
    "c3",
  ];

  if (largeHints.some((hint) => name.includes(hint))) return "large";
  if (smallHints.some((hint) => name.includes(hint))) return "small";

  return "medium";
}

function distanceKm(a: Coordinate, b: Coordinate) {
  const r = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;

  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);

  return Number((r * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))).toFixed(2));
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  if (authLoading) {
    return (
      <SafeAreaProvider>
      <StatusBar style="dark" backgroundColor="#F5F5F7" />
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" backgroundColor="#F5F5F7" />
      {session ? <SpotteroApp session={session} /> : <AuthScreen />}
    </SafeAreaProvider>
  );
}

function AuthScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  async function signIn() {
    if (!email.trim() || !password.trim()) {
      Alert.alert("Missing details", "Enter email and password.");
      return;
    }

    if (!acceptedTerms) {
      Alert.alert("Agreement required", "Please accept the beta Terms of Use and Privacy Notice before continuing.");
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    setLoading(false);

    if (error) Alert.alert("Login error", error.message);
  }

  async function signUp() {
    if (!email.trim() || !password.trim()) {
      Alert.alert("Missing details", "Enter email and password.");
      return;
    }

    if (!acceptedTerms) {
      Alert.alert("Agreement required", "Please accept the beta Terms of Use and Privacy Notice before continuing.");
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { name: email.trim() } },
    });

    setLoading(false);

    if (error) Alert.alert("Signup error", error.message);
    else Alert.alert("Signup successful", "Check your email if confirmation is enabled.");
  }

  async function signInWithOAuthProvider(provider: Provider, label: string) {
    if (!acceptedTerms) {
      Alert.alert("Agreement required", "Please accept the beta Terms of Use and Privacy Notice before continuing.");
      return;
    }

    try {
      setLoading(true);

      const redirectTo = makeRedirectUri({
        scheme: "spottero",
        path: "auth/callback",
      });

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          skipBrowserRedirect: true,
        },
      });

      if (error) {
        Alert.alert(`${label} login error`, error.message);
        return;
      }

      if (!data.url) {
        Alert.alert(`${label} login error`, "No login URL returned from Supabase.");
        return;
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

      if (result.type !== "success") return;

      const callbackUrl = result.url;

      const queryString = callbackUrl.includes("?")
        ? callbackUrl.split("?")[1]?.split("#")[0]
        : "";

      const hashString = callbackUrl.includes("#") ? callbackUrl.split("#")[1] : "";

      const queryParams = new URLSearchParams(queryString);
      const hashParams = new URLSearchParams(hashString);

      const code = queryParams.get("code");

      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

        if (exchangeError) {
          Alert.alert(`${label} login error`, exchangeError.message);
        }

        return;
      }

      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");

      if (accessToken && refreshToken) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (sessionError) {
          Alert.alert(`${label} login error`, sessionError.message);
        }

        return;
      }

      Alert.alert(`${label} login error`, `No session returned from ${label}.`);
    } catch {
      Alert.alert(`${label} login error`, `Could not complete ${label} login.`);
    } finally {
      setLoading(false);
    }
  }

  function signInWithApple() {
    return signInWithOAuthProvider("apple", "Apple");
  }

  function signInWithGoogle() {
    return signInWithOAuthProvider("google", "Google");
  }


  function showTerms() {
    Alert.alert(
      "Spottero Beta Terms",
      "Spottero is a beta community coordination tool. Parking availability is user-generated and is not guaranteed. You are responsible for obeying local parking rules, road laws, private-property restrictions, and safety requirements. Do not list illegal, unsafe, restricted, or unavailable parking spots. Spottero may remove listings or accounts that appear abusive, unsafe, fraudulent, or unlawful."
    );
  }

  function showPrivacyNotice() {
    Alert.alert(
      "Privacy Notice",
      "Spottero uses account details, vehicle details, approximate location, listed spot locations, and handoff activity to operate the beta. Location and parking data may be shared with the relevant owner/driver during a handoff. Do not use the app if you are uncomfortable sharing this information during testing."
    );
  }

  return (
    <SafeAreaView style={styles.authContainer} edges={["top", "left", "right", "bottom"]}>
      <Text style={styles.authTitle}>Spottero</Text>

      <Pressable style={styles.appleButton} onPress={signInWithApple} disabled={loading}>
        <Text style={styles.appleButtonText}>Continue with Apple</Text>
      </Pressable>

      <Pressable style={styles.googleButton} onPress={signInWithGoogle} disabled={loading}>
        <Text style={styles.googleButtonText}>Continue with Google</Text>
      </Pressable>

      <Text style={styles.dividerText}>or continue with email</Text>

      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        placeholderTextColor="#8b93a7"
        autoCapitalize="none"
        keyboardType="email-address"
        style={styles.input}
      />

      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="Password"
        placeholderTextColor="#8b93a7"
        secureTextEntry
        style={styles.input}
      />

      <Pressable style={styles.agreementBox} onPress={() => setAcceptedTerms((prev) => !prev)}>
        <View style={[styles.checkbox, acceptedTerms && styles.checkboxChecked]}>
          <Text style={styles.checkboxMark}>{acceptedTerms ? "✓" : ""}</Text>
        </View>
        <Text style={styles.agreementText}>
          I agree to the Spottero beta Terms of Use and Privacy Notice.
        </Text>
      </Pressable>

      <View style={styles.legalLinksRow}>
        <Pressable onPress={showTerms}>
          <Text style={styles.legalLink}>View Terms</Text>
        </Pressable>
        <Text style={styles.legalSeparator}>•</Text>
        <Pressable onPress={showPrivacyNotice}>
          <Text style={styles.legalLink}>View Privacy Notice</Text>
        </Pressable>
      </View>

      <Pressable style={styles.primaryButton} onPress={signIn} disabled={loading}>
        <Text style={styles.primaryButtonText}>{loading ? "Please wait..." : "Login"}</Text>
      </Pressable>

      <Pressable style={styles.secondaryButton} onPress={signUp} disabled={loading}>
        <Text style={styles.secondaryButtonText}>Sign Up</Text>
      </Pressable>
    </SafeAreaView>
  );
}

function SpotteroApp({ session }: { session: Session }) {
  const cameraRef = useRef<Mapbox.Camera>(null);
  const suppressDestinationSearchRef = useRef(false);
  const suppressSpotAddressSearchRef = useRef(false);
  const userId = session.user.id;

  const [screen, setScreen] = useState<Screen>("market");
  const [menuOpen, setMenuOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [lastLiveUpdate, setLastLiveUpdate] = useState<string | null>(null);

  const [name, setName] = useState(session.user.email ?? "Spottero User");
  const [subscriptionActive, setSubscriptionActive] = useState(true);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [sendingFeedback, setSendingFeedback] = useState(false);

  const [region, setRegion] = useState(initialRegion);
  const [locationReady, setLocationReady] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [currentCoordinate, setCurrentCoordinate] = useState<Coordinate | null>(null);

  const [destination, setDestination] = useState("");
  const [selectedDestination, setSelectedDestination] = useState<MapboxResult | null>(null);
  const [destinationCoordinate, setDestinationCoordinate] = useState<Coordinate | null>(null);
  const [destinationResults, setDestinationResults] = useState<MapboxResult[]>([]);
  const [searchingDestination, setSearchingDestination] = useState(false);

  const [cars, setCars] = useState<Car[]>([]);
  const [activeCarId, setActiveCarId] = useState<string | null>(null);
  const [editingCarId, setEditingCarId] = useState<string | null>(null);

  const [vehicleMakes, setVehicleMakes] = useState<VehicleMake[]>([]);
  const [vehicleModels, setVehicleModels] = useState<VehicleModel[]>([]);
  const [loadingVehicleMakes, setLoadingVehicleMakes] = useState(false);
  const [loadingVehicleModels, setLoadingVehicleModels] = useState(false);
  const [selectedMakeId, setSelectedMakeId] = useState<string | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [makeSearch, setMakeSearch] = useState("");
  const [modelSearch, setModelSearch] = useState("");
  const [yearSearch, setYearSearch] = useState("");
  const [colorSearch, setColorSearch] = useState("");
  const [debouncedMakeSearch, setDebouncedMakeSearch] = useState("");
  const [debouncedModelSearch, setDebouncedModelSearch] = useState("");
  const [debouncedYearSearch, setDebouncedYearSearch] = useState("");
  const [debouncedColorSearch, setDebouncedColorSearch] = useState("");
  const [carPickerOpen, setCarPickerOpen] = useState<"make" | "model" | "year" | "color" | null>(null);

  const [carMake, setCarMake] = useState("");
  const [carModel, setCarModel] = useState("");
  const [carYear, setCarYear] = useState("");
  const [carSize, setCarSize] = useState<CarSize>("medium");
  const [carColor, setCarColor] = useState("Black");
  const [carLicensePlate, setCarLicensePlate] = useState("");

  const [spots, setSpots] = useState<Spot[]>([]);
  const [handoffs, setHandoffs] = useState<Handoff[]>([]);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [trustStatsByUserId, setTrustStatsByUserId] = useState<Record<string, TrustStats>>({});
  const [expoPushToken, setExpoPushToken] = useState<string | null>(null);
  const [ownerSpotSize, setOwnerSpotSize] = useState<CarSize>("medium");

  const [spotAddress, setSpotAddress] = useState("");
  const [spotCoordinate, setSpotCoordinate] = useState<Coordinate | null>(null);
  const [editingSpotId, setEditingSpotId] = useState<string | null>(null);
  const [spotAddressResults, setSpotAddressResults] = useState<MapboxResult[]>([]);
  const [searchingSpotAddress, setSearchingSpotAddress] = useState(false);
  const [spotAvailabilityMinutes, setSpotAvailabilityMinutes] = useState(10);
  const [nowTick, setNowTick] = useState(Date.now());

  const filteredVehicleMakes = useMemo(() => {
    const query = debouncedMakeSearch.trim().toLowerCase();

    return vehicleMakes
      .filter((make) => !query || make.name.toLowerCase().includes(query))
      .slice(0, 8);
  }, [vehicleMakes, debouncedMakeSearch]);

  const filteredVehicleModels = useMemo(() => {
    const query = debouncedModelSearch.trim().toLowerCase();

    return vehicleModels
      .filter((model) => !query || model.name.toLowerCase().includes(query))
      .slice(0, 10);
  }, [vehicleModels, debouncedModelSearch]);

  const filteredCarYears = useMemo(() => {
    const query = debouncedYearSearch.trim();

    return CAR_YEARS.filter((year) => !query || year.includes(query)).slice(0, 8);
  }, [debouncedYearSearch]);

  const filteredCarColors = useMemo(() => {
    const query = debouncedColorSearch.trim().toLowerCase();

    return CAR_COLORS.filter((color) => !query || color.toLowerCase().includes(query));
  }, [debouncedColorSearch]);

  useEffect(() => {
    const interval = setInterval(() => {
      setNowTick(Date.now());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedMakeSearch(makeSearch), 250);
    return () => clearTimeout(timeout);
  }, [makeSearch]);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedModelSearch(modelSearch), 250);
    return () => clearTimeout(timeout);
  }, [modelSearch]);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedYearSearch(yearSearch), 250);
    return () => clearTimeout(timeout);
  }, [yearSearch]);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedColorSearch(colorSearch), 250);
    return () => clearTimeout(timeout);
  }, [colorSearch]);

  useEffect(() => {
    getUserLocation();
    loadInitialData();
    loadVehicleMakes();
    registerForPushNotifications();
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      expireOldOwnedSpots();
      expireOwnedSpotsWhenAway();
    }, 15000);

    return () => clearInterval(interval);
  }, [spots, currentCoordinate, userId]);

  useEffect(() => {
    const spotsChannel = supabase
      .channel(`spots-live-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "spots" }, async () => {
        await loadSpots();
        setLastLiveUpdate(new Date().toLocaleTimeString());
      })
      .subscribe();

    const handoffsChannel = supabase
      .channel(`handoffs-live-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "handoffs" }, async () => {
        await loadHandoffs();
        setLastLiveUpdate(new Date().toLocaleTimeString());
      })
      .subscribe();

    const carsChannel = supabase
      .channel(`cars-live-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "cars", filter: `user_id=eq.${userId}` },
        async () => {
          await loadCars();
          setLastLiveUpdate(new Date().toLocaleTimeString());
        }
      )
      .subscribe();

    const profilesChannel = supabase
      .channel(`profiles-live-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles", filter: `id=eq.${userId}` },
        async () => {
          await loadProfile();
          setLastLiveUpdate(new Date().toLocaleTimeString());
        }
      )
      .subscribe();

    const ratingsChannel = supabase
      .channel(`ratings-live-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "ratings" }, async () => {
        await loadRatings();
        setLastLiveUpdate(new Date().toLocaleTimeString());
      })
      .subscribe();

    return () => {
      supabase.removeChannel(spotsChannel);
      supabase.removeChannel(handoffsChannel);
      supabase.removeChannel(carsChannel);
      supabase.removeChannel(profilesChannel);
      supabase.removeChannel(ratingsChannel);
    };
  }, [userId]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      if (suppressDestinationSearchRef.current) {
        suppressDestinationSearchRef.current = false;
        return;
      }

      searchDestination(destination);
    }, 450);

    return () => clearTimeout(timeout);
  }, [destination]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      if (suppressSpotAddressSearchRef.current) {
        suppressSpotAddressSearchRef.current = false;
        return;
      }

      searchSpotAddress(spotAddress);
    }, 450);

    return () => clearTimeout(timeout);
  }, [spotAddress]);

  const activeCar = useMemo(
    () => cars.find((car) => car.id === activeCarId) ?? null,
    [cars, activeCarId]
  );

  const activeHandoff = handoffs.find((h) => h.status !== "completed" && h.status !== "cancelled");
  const claimedSpotId = activeHandoff?.spot_id ?? null;

  useEffect(() => {
    const userIds = new Set<string>([userId]);

    for (const handoff of handoffs) {
      userIds.add(handoff.owner_id);
      userIds.add(handoff.driver_id);
    }

    loadTrustStatsForUsers(Array.from(userIds));
  }, [handoffs, userId]);

  useEffect(() => {
    if (!activeHandoff || activeHandoff.status !== "claimed" || activeHandoff.driver_id !== userId) {
      return;
    }

    trackDriverProgress(activeHandoff);

    const interval = setInterval(() => {
      trackDriverProgress(activeHandoff);
    }, 60000);

    return () => clearInterval(interval);
  }, [activeHandoff?.id, activeHandoff?.status, userId, spots]);

  const walletBalance = useMemo(() => {
    return handoffs
      .filter((h) => h.owner_id === userId && h.status === "completed")
      .reduce((sum, h) => sum + Number(h.price), 0);
  }, [handoffs, userId]);

  const compatibleSpots = useMemo(() => {
    if (!activeCar) return [];

    const driverCoordinate = currentCoordinate ?? {
      latitude: region.latitude,
      longitude: region.longitude,
    };

    return spots
      .filter((spot) => spot.status === "available")
      .filter((spot) => spot.owner_id !== userId)
      .filter((spot) => isCompatible(activeCar.size, spot.size))
      .filter((spot) => getRemainingSeconds(spot.available_until, nowTick) > 0)
      .filter((spot) => {
        const kmToSpot = distanceKm(driverCoordinate, {
          latitude: spot.lat,
          longitude: spot.lng,
        });
        const etaMinutes = estimateDriveMinutes(kmToSpot);
        const remainingMinutes = getRemainingSeconds(spot.available_until, nowTick) / 60;

        return etaMinutes <= MAX_AVAILABILITY_MINUTES && remainingMinutes >= etaMinutes;
      })
      .sort((a, b) => {
        const target = destinationCoordinate ?? {
          latitude: region.latitude,
          longitude: region.longitude,
        };

        const da = distanceKm(target, { latitude: a.lat, longitude: a.lng });
        const db = distanceKm(target, { latitude: b.lat, longitude: b.lng });

        return da - db;
      });
  }, [spots, activeCar, destinationCoordinate, region, userId, currentCoordinate, nowTick]);

  const activeMapSpots = spots.filter(
    (spot) =>
      ["available", "claimed"].includes(spot.status) &&
      (spot.status === "claimed" || getRemainingSeconds(spot.available_until, nowTick) > 0)
  );

  const myListedSpots = spots
    .filter((spot) => spot.owner_id === userId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const activeOwnedListedSpots = myListedSpots.filter((spot) => {
    if (spot.status === "claimed") return true;
    if (spot.status !== "available") return false;
    return getRemainingSeconds(spot.available_until, nowTick) > 0;
  });

  const activeOwnedAvailableSpot =
    activeOwnedListedSpots.find((spot) => spot.status === "available") ?? null;

  const latestCancelledOwnerHandoff =
    handoffs
      .filter((handoff) => handoff.owner_id === userId && handoff.status === "cancelled")
      .sort(
        (a, b) =>
          Date.parse(b.completed_at ?? b.created_at) -
          Date.parse(a.completed_at ?? a.created_at)
      )[0] ?? null;

  const latestCancelledOwnerSpot = latestCancelledOwnerHandoff
    ? spots.find((spot) => spot.id === latestCancelledOwnerHandoff.spot_id)
    : undefined;

  const claimedHistory = handoffs
    .filter((handoff) => handoff.driver_id === userId && handoff.status === "completed")
    .sort(
      (a, b) =>
        Date.parse(b.completed_at ?? b.created_at) -
        Date.parse(a.completed_at ?? a.created_at)
    );

  const bestSpotId = compatibleSpots[0]?.id;

  const searchInfoText = useMemo(() => {
    const coordinate = currentCoordinate ?? destinationCoordinate ?? null;

    if (!coordinate || !destinationCoordinate) {
      return "Select a destination to see spots that will still be available when you arrive.";
    }

    const distanceToDestination = distanceKm(coordinate, destinationCoordinate);
    const etaToDestination = estimateDriveMinutes(distanceToDestination);

    if (etaToDestination > MAX_AVAILABILITY_MINUTES) {
      return "You are more than 30 minutes away. More spots will appear as you get closer and your estimated arrival time drops to 30 minutes or less.";
    }

    return `Showing spots likely to remain available for your estimated arrival window of about ${etaToDestination} min.`;
  }, [currentCoordinate, destinationCoordinate]);

  function moveCamera(coordinate: Coordinate, zoomLevel = 15) {
    if (!mapReady) return;

    cameraRef.current?.setCamera({
      centerCoordinate: [coordinate.longitude, coordinate.latitude],
      zoomLevel,
      animationDuration: 800,
    });
  }

  async function loadVehicleMakes() {
    setLoadingVehicleMakes(true);

    const { data, error } = await supabase
      .from("vehicle_makes")
      .select("id, name, nhtsa_make_id")
      .order("name", { ascending: true });

    setLoadingVehicleMakes(false);

    if (error) {
      Alert.alert("Vehicle makes error", error.message);
      return;
    }

    setVehicleMakes((data ?? []) as VehicleMake[]);
  }

  async function loadVehicleModels(makeId: string) {
    setLoadingVehicleModels(true);

    const { data, error } = await supabase
      .from("vehicle_models")
      .select("id, make_id, name, nhtsa_model_id, vehicle_type, size")
      .eq("make_id", makeId)
      .order("name", { ascending: true });

    setLoadingVehicleModels(false);

    if (error) {
      Alert.alert("Vehicle models error", error.message);
      return;
    }

    setVehicleModels((data ?? []) as VehicleModel[]);
  }

  async function loadInitialData() {
    setLoadingData(true);
    await Promise.all([
      loadProfile(),
      loadCars(),
      loadSpots(),
      loadHandoffs(),
      loadRatings(),
      loadTrustStatsForUsers([userId]),
    ]);
    setLoadingData(false);
  }

  async function loadProfile() {
    const { data, error } = await supabase
      .from("profiles")
      .select("name, subscription_active")
      .eq("id", userId)
      .maybeSingle();

    if (error) return;

    if (data) {
      setName(data.name);
      setSubscriptionActive(Boolean(data.subscription_active));
    }
  }

  async function loadCars() {
    const { data, error } = await supabase
      .from("cars")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) {
      Alert.alert("Cars error", error.message);
      return;
    }

    const loaded = (data ?? []) as Car[];
    setCars(loaded);

    const active = loaded.find((car) => car.is_active) ?? loaded[0];
    setActiveCarId(active?.id ?? null);
  }

  async function loadSpots() {
    const { data, error } = await supabase
      .from("spots")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      Alert.alert("Spots error", error.message);
      return;
    }

    setSpots((data ?? []) as Spot[]);
  }

  async function loadHandoffs() {
    const { data, error } = await supabase
      .from("handoffs")
      .select("*")
      .or(`owner_id.eq.${userId},driver_id.eq.${userId}`)
      .order("created_at", { ascending: false });

    if (error) {
      Alert.alert("Handoffs error", error.message);
      return;
    }

    setHandoffs((data ?? []) as Handoff[]);
  }

  async function loadRatings() {
    const { data, error } = await supabase
      .from("ratings")
      .select("*")
      .eq("from_user", userId);

    if (error) {
      return;
    }

    setRatings((data ?? []) as Rating[]);
  }

  async function loadTrustStatsForUsers(userIds: string[]) {
    const uniqueUserIds = Array.from(new Set(userIds.filter(Boolean)));

    if (uniqueUserIds.length === 0) return;

    const { data, error } = await supabase
      .from("user_trust_stats")
      .select("user_id, average_rating, ratings_count, spots_listed_count, spots_claimed_count")
      .in("user_id", uniqueUserIds);

    if (error) {
      return;
    }

    setTrustStatsByUserId((prev) => {
      const next = { ...prev };

      for (const item of data ?? []) {
        const stats = item as TrustStats;
        next[stats.user_id] = {
          user_id: stats.user_id,
          average_rating:
            stats.average_rating === null || stats.average_rating === undefined
              ? null
              : Number(stats.average_rating),
          ratings_count: Number(stats.ratings_count ?? 0),
          spots_listed_count: Number(stats.spots_listed_count ?? 0),
          spots_claimed_count: Number(stats.spots_claimed_count ?? 0),
        };
      }

      return next;
    });
  }

  async function registerForPushNotifications() {
    try {
      const permission = await Notifications.getPermissionsAsync();
      let finalStatus = permission.status;

      if (finalStatus !== "granted") {
        const request = await Notifications.requestPermissionsAsync();
        finalStatus = request.status;
      }

      if (finalStatus !== "granted") return;

      await Notifications.setNotificationChannelAsync("spottero-default", {
        name: "Spottero",
        importance: Notifications.AndroidImportance.MAX,
      });

      const tokenData = await Notifications.getExpoPushTokenAsync();
      const token = tokenData.data;

      setExpoPushToken(token);

      await supabase
        .from("profiles")
        .update({ expo_push_token: token })
        .eq("id", userId);
    } catch {
      // Push notifications are optional. The app should keep working if registration fails.
    }
  }

  async function sendPushNotificationToUser(
    targetUserId: string,
    title: string,
    body: string,
    data: Record<string, string> = {}
  ) {
    if (targetUserId === userId && expoPushToken) {
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data },
        trigger: null,
      });
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("expo_push_token")
      .eq("id", targetUserId)
      .maybeSingle();

    const token = profile?.expo_push_token;

    if (!token) return;

    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: token,
        sound: "default",
        title,
        body,
        data,
      }),
    });
  }

  function renderTrustStats(userIdToShow: string, label: string) {
    const stats = trustStatsByUserId[userIdToShow];

    if (!stats) {
      return (
        <Text style={styles.cardText}>
          {label}: Rating pending · 0 listed · 0 claimed
        </Text>
      );
    }

    const ratingText =
      stats.average_rating === null ? "No ratings yet" : `★ ${stats.average_rating.toFixed(1)} (${stats.ratings_count})`;

    return (
      <Text style={styles.cardText}>
        {label}: {ratingText} · Listed {stats.spots_listed_count} · Claimed {stats.spots_claimed_count}
      </Text>
    );
  }


  function hasRatedHandoff(handoffId: string) {
    return ratings.some((rating) => rating.handoff_id === handoffId && rating.from_user === userId);
  }

  async function submitRating(handoff: Handoff, rating: number) {
    if (handoff.status !== "completed") {
      Alert.alert("Rating unavailable", "You can rate only completed handoffs.");
      return;
    }

    if (hasRatedHandoff(handoff.id)) {
      Alert.alert("Already rated", "You already rated this handoff.");
      return;
    }

    const toUser = handoff.driver_id === userId ? handoff.owner_id : handoff.driver_id;

    if (toUser === userId) {
      Alert.alert("Rating unavailable", "You cannot rate yourself.");
      return;
    }

    const { data, error } = await supabase
      .from("ratings")
      .insert({
        handoff_id: handoff.id,
        from_user: userId,
        to_user: toUser,
        rating,
      })
      .select("*")
      .single();

    if (error) {
      Alert.alert("Rating error", error.message);
      return;
    }

    setRatings((prev) => [data as Rating, ...prev]);
    await loadTrustStatsForUsers([userId, toUser]);
    Alert.alert("Thanks", "Your rating was saved.");
  }

  function renderRatingButtons(handoff: Handoff) {
    if (handoff.status !== "completed") return null;

    if (handoff.driver_id !== userId && handoff.owner_id !== userId) return null;

    if (hasRatedHandoff(handoff.id)) {
      return <Text style={styles.success}>You rated this handoff.</Text>;
    }

    return (
      <View style={styles.ratingBox}>
        <Text style={styles.label}>
          Rate {handoff.driver_id === userId ? "owner" : "driver"}
        </Text>
        <View style={styles.ratingRow}>
          {[1, 2, 3, 4, 5].map((rating) => (
            <Pressable
              key={rating}
              style={styles.ratingButton}
              onPress={() => submitRating(handoff, rating)}
            >
              <Text style={styles.ratingButtonText}>{rating}★</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  async function getCurrentLocationCoordinate() {
    const { status } = await Location.requestForegroundPermissionsAsync();

    if (status !== "granted") {
      Alert.alert("Location permission needed", "Allow location access.");
      return null;
    }

    const loc = await Location.getCurrentPositionAsync({});
    const coordinate = {
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
    };

    setCurrentCoordinate(coordinate);
    return coordinate;
  }

  async function getUserLocation() {
    const coordinate = await getCurrentLocationCoordinate();

    if (!coordinate) {
      Alert.alert("Location unavailable", "Using demo map location.");
      return;
    }

    const newRegion = {
      ...coordinate,
      latitudeDelta: 0.018,
      longitudeDelta: 0.018,
    };

    setRegion(newRegion);
    setLocationReady(true);

    setTimeout(() => {
      moveCamera(newRegion, 15);
    }, 250);
  }

  async function locateMe() {
    const coordinate = await getCurrentLocationCoordinate();

    if (!coordinate) return;

    const newRegion = {
      ...coordinate,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };

    setRegion(newRegion);
    setLocationReady(true);
    moveCamera(newRegion, 15);
  }

  function formatCoordinateLabel(coordinate: Coordinate) {
    return `${coordinate.latitude.toFixed(5)}, ${coordinate.longitude.toFixed(5)}`;
  }

  function formatReverseGeocodeAddress(place: Location.LocationGeocodedAddress | null | undefined) {
    if (!place) return null;

    const streetLine = [place.streetNumber, place.street].filter(Boolean).join(" ");
    const parts = [
      place.name && place.name !== streetLine ? place.name : null,
      streetLine || null,
      place.district,
      place.city,
      place.region,
      place.postalCode,
      place.country,
    ].filter(Boolean);

    return parts.length > 0 ? parts.join(", ") : null;
  }

  async function getCurrentLocationLabel(coordinate: Coordinate) {
    const fallback = `Current location (${formatCoordinateLabel(coordinate)})`;

    try {
      const [place] = await Location.reverseGeocodeAsync(coordinate);
      return formatReverseGeocodeAddress(place) ?? fallback;
    } catch {
      return fallback;
    }
  }

  async function useCurrentLocationAsDestination() {
    const coordinate = await getCurrentLocationCoordinate();
    if (!coordinate) return;

    const label = await getCurrentLocationLabel(coordinate);

    suppressDestinationSearchRef.current = true;
    setDestination(label);
    setSelectedDestination({
      id: "current-location",
      place_name: label,
      center: [coordinate.longitude, coordinate.latitude],
    });
    setDestinationCoordinate(coordinate);
    setDestinationResults([]);

    await searchParkingAtCoordinate(coordinate);
  }

  async function useCurrentLocationAsSpot() {
    const coordinate = await getCurrentLocationCoordinate();
    if (!coordinate) return;

    const label = await getCurrentLocationLabel(coordinate);
    const newRegion = {
      ...coordinate,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };

    suppressSpotAddressSearchRef.current = true;
    setSpotAddress(label);
    setSpotCoordinate(coordinate);
    setSpotAddressResults([]);
    setRegion(newRegion);
    moveCamera(newRegion, 16);
  }

  async function trackDriverProgress(handoff: Handoff) {
    const spot = spots.find((item) => item.id === handoff.spot_id);

    if (!spot || handoff.status !== "claimed" || handoff.driver_id !== userId) return;

    const coordinate = await getCurrentLocationCoordinate();
    if (!coordinate) return;

    const previousCoordinate =
      handoff.driver_last_lat !== null && handoff.driver_last_lng !== null
        ? {
            latitude: handoff.driver_last_lat,
            longitude: handoff.driver_last_lng,
          }
        : null;

    const movedKm = previousCoordinate ? distanceKm(previousCoordinate, coordinate) : DRIVER_MOVED_THRESHOLD_KM;
    const hasMoved = movedKm >= DRIVER_MOVED_THRESHOLD_KM;
    const etaMinutes = estimateDriveMinutes(
      distanceKm(coordinate, { latitude: spot.lat, longitude: spot.lng })
    );

    const lastMovedAt = hasMoved || !handoff.driver_last_moved_at
      ? new Date().toISOString()
      : handoff.driver_last_moved_at;

    const minutesStill = Math.floor((Date.now() - Date.parse(lastMovedAt)) / 60000);
    const shouldWarnOwner = minutesStill >= DRIVER_STUCK_MINUTES && etaMinutes > 1;

    const { data, error } = await supabase
      .from("handoffs")
      .update({
        driver_last_lat: coordinate.latitude,
        driver_last_lng: coordinate.longitude,
        driver_last_moved_at: lastMovedAt,
        driver_eta_minutes: etaMinutes,
        owner_timeout_warning: shouldWarnOwner,
      })
      .eq("id", handoff.id)
      .eq("driver_id", userId)
      .eq("status", "claimed")
      .select("*")
      .single();

    if (!error && data) {
      setHandoffs((prev) =>
        prev.map((item) => (item.id === handoff.id ? (data as Handoff) : item))
      );

      if (shouldWarnOwner && !handoff.owner_timeout_warning) {
        await sendPushNotificationToUser(
          handoff.owner_id,
          "Driver may be delayed",
          "The driver appears not to be moving. You can cancel and re-advertise your spot.",
          { screen: "active", handoffId: handoff.id }
        );
      }
    }
  }

  async function mapboxSearch(query: string) {
    const trimmed = query.trim();

    if (trimmed.length < 3) return [];

    const encoded = encodeURIComponent(trimmed);
    const proximity = `${region.longitude},${region.latitude}`;

    const url =
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encoded}.json` +
      `?access_token=${MAPBOX_TOKEN}` +
      `&autocomplete=true` +
      `&limit=5` +
      `&types=address,place,postcode,locality,neighborhood` +
      `&language=en` +
      `&proximity=${proximity}`;

    const response = await fetch(url);
    if (!response.ok) throw new Error("Mapbox request failed");

    const data = await response.json();

    return (data.features ?? []).map((item: any) => ({
      id: item.id,
      place_name: item.place_name,
      center: item.center,
    })) as MapboxResult[];
  }

  async function searchDestination(query: string) {
    if (query.trim().length < 3) {
      setDestinationResults([]);
      return;
    }

    if (!MAPBOX_TOKEN) return;

    try {
      setSearchingDestination(true);
      const results = await mapboxSearch(query);
      setDestinationResults(results);
    } catch {
      Alert.alert("Search error", "Could not search destinations.");
    } finally {
      setSearchingDestination(false);
    }
  }

  async function searchSpotAddress(query: string) {
    if (spotCoordinate) return;

    if (query.trim().length < 3) {
      setSpotAddressResults([]);
      return;
    }

    if (!MAPBOX_TOKEN) return;

    try {
      setSearchingSpotAddress(true);
      const results = await mapboxSearch(query);
      setSpotAddressResults(results);
    } catch {
      Alert.alert("Address search error", "Could not search this address.");
    } finally {
      setSearchingSpotAddress(false);
    }
  }

  function selectDestination(result: MapboxResult) {
    const [longitude, latitude] = result.center;

    const newRegion = {
      latitude,
      longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };

    setSelectedDestination(result);
    setDestination(result.place_name);
    setDestinationResults([]);
    setDestinationCoordinate({ latitude, longitude });
    setNavigating(false);
    setRegion(newRegion);

    setTimeout(() => {
      moveCamera(newRegion, 15);
    }, 250);
  }

  function selectSpotAddress(result: MapboxResult) {
    const [longitude, latitude] = result.center;

    const coordinate = { latitude, longitude };

    setSpotAddress(result.place_name);
    setSpotCoordinate(coordinate);
    setSpotAddressResults([]);

    const newRegion = {
      latitude,
      longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };

    setRegion(newRegion);

    setTimeout(() => {
      moveCamera(coordinate, 16);
    }, 250);
  }

  function resetSpotForm() {
    setSpotAddress("");
    setSpotCoordinate(null);
    setEditingSpotId(null);
    setSpotAddressResults([]);
    setOwnerSpotSize("medium");
    setSpotAvailabilityMinutes(10);
  }

  function resetCarForm() {
    setEditingCarId(null);
    setSelectedMakeId(null);
    setSelectedModelId(null);
    setVehicleModels([]);
    setMakeSearch("");
    setModelSearch("");
    setYearSearch("");
    setColorSearch("");
    setCarPickerOpen(null);
    setCarMake("");
    setCarModel("");
    setCarYear("");
    setCarLicensePlate("");
    setCarSize("medium");
    setCarColor("Black");
  }

  async function startEditCar(car: Car) {
    setEditingCarId(car.id);
    setCarMake(car.make);
    setCarModel(car.model);
    setCarYear(car.year);
    setCarLicensePlate(car.license_plate ?? "");
    setCarSize(car.size);
    setCarColor(car.color ?? "Black");
    setMakeSearch(car.make);
    setModelSearch(car.model);
    setYearSearch(car.year);
    setColorSearch(car.color ?? "");
    setCarPickerOpen(null);

    const existingMake = vehicleMakes.find(
      (make) => make.name.toLowerCase() === car.make.toLowerCase()
    );

    if (existingMake) {
      setSelectedMakeId(existingMake.id);
      await loadVehicleModels(existingMake.id);
    } else {
      setSelectedMakeId(null);
      setSelectedModelId(null);
      setVehicleModels([]);
    }
  }

  async function selectVehicleMake(make: VehicleMake) {
    setSelectedMakeId(make.id);
    setSelectedModelId(null);
    setCarMake(make.name);
    setCarModel("");
    setMakeSearch(make.name);
    setModelSearch("");
    setVehicleModels([]);
    await loadVehicleModels(make.id);
    setCarPickerOpen("model");
  }

  function selectVehicleModel(model: VehicleModel) {
    setSelectedModelId(model.id);
    setCarModel(model.name);
    setModelSearch(model.name);
    setCarSize(model.size ?? inferCarSizeFromModel(model.name));
    setCarPickerOpen("year");
  }

  function navigate(target: Screen) {
    setScreen(target);
    setMenuOpen(false);
  }

  async function addCar() {
    if (!carMake.trim() || !carModel.trim() || !carYear.trim() || !carLicensePlate.trim()) {
      Alert.alert("Missing details", "Choose make, model, year, color, and enter license plate.");
      return;
    }

    const carPayload = {
      make: carMake.trim(),
      model: carModel.trim(),
      year: carYear.trim(),
      size: carSize,
      color: carColor,
      license_plate: carLicensePlate.trim().toUpperCase(),
    };

    if (editingCarId) {
      const { data, error } = await supabase
        .from("cars")
        .update(carPayload)
        .eq("id", editingCarId)
        .eq("user_id", userId)
        .select("*")
        .single();

      if (error) {
        Alert.alert("Update car error", error.message);
        return;
      }

      setCars((prev) =>
        prev.map((car) => (car.id === editingCarId ? (data as Car) : car))
      );

      resetCarForm();
      Alert.alert("Car updated", "Your car has been updated.");
      return;
    }

    const shouldBeActive = cars.length === 0;

    const { data, error } = await supabase
      .from("cars")
      .insert({
        user_id: userId,
        ...carPayload,
        is_active: shouldBeActive,
      })
      .select("*")
      .single();

    if (error) {
      Alert.alert("Add car error", error.message);
      return;
    }

    setCars((prev) => [data as Car, ...prev]);
    setActiveCarId(data.id);
    resetCarForm();

    Alert.alert("Car added", "Your car has been saved.");
  }

  async function selectCar(carId: string) {
    setActiveCarId(carId);

    await supabase.from("cars").update({ is_active: false }).eq("user_id", userId);
    await supabase.from("cars").update({ is_active: true }).eq("id", carId);

    setCars((prev) =>
      prev.map((car) => ({
        ...car,
        is_active: car.id === carId,
      }))
    );
  }

  async function deleteCar(car: Car) {
    Alert.alert("Delete car", "Remove this car from your account?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase
            .from("cars")
            .delete()
            .eq("id", car.id)
            .eq("user_id", userId);

          if (error) {
            Alert.alert("Delete car error", error.message);
            return;
          }

          const remainingCars = cars.filter((item) => item.id !== car.id);
          setCars(remainingCars);

          if (activeCarId === car.id) {
            const nextCar = remainingCars[0] ?? null;
            setActiveCarId(nextCar?.id ?? null);

            if (nextCar) {
              await supabase.from("cars").update({ is_active: true }).eq("id", nextCar.id);
            }
          }

          if (editingCarId === car.id) resetCarForm();

          Alert.alert("Car deleted", "The car has been removed.");
        },
      },
    ]);
  }

  function validateParkingSearchReady() {
    if (!activeCar) {
      Alert.alert("No car selected", "Add and select a car first.");
      navigate("cars");
      return false;
    }

    if (!activeCar.license_plate) {
      Alert.alert("License plate required", "Add a license plate to your selected car first.");
      navigate("cars");
      return false;
    }

    return true;
  }

  async function searchParkingAtCoordinate(coordinate: Coordinate) {
    if (!validateParkingSearchReady()) {
      return;
    }

    setNavigating(false);
    await getCurrentLocationCoordinate();
    await loadSpots();

    const destinationRegion = {
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      latitudeDelta: 0.012,
      longitudeDelta: 0.012,
    };

    setRegion(destinationRegion);
    moveCamera(destinationRegion, 15);
  }

  async function searchParking() {
    if (!selectedDestination || !destinationCoordinate) {
      Alert.alert("Destination required", "Search and select a destination first.");
      return;
    }

    await searchParkingAtCoordinate(destinationCoordinate);
  }

  async function listMySpot() {
    if (!spotAddress.trim() || !spotCoordinate) {
      Alert.alert("Address required", "Search and select the exact parking spot address.");
      return;
    }

    const ownerCoordinate = await getCurrentLocationCoordinate();
    if (!ownerCoordinate) return;

    const distanceFromSpot = distanceKm(ownerCoordinate, spotCoordinate);
    if (distanceFromSpot > OWNER_AWAY_THRESHOLD_KM) {
      Alert.alert(
        "Too far from spot",
        "You need to be at or very close to the parking spot before listing it."
      );
      return;
    }

    const price = getPrice();
    const minutes = clampAvailabilityMinutes(spotAvailabilityMinutes);
    const availableUntil = new Date(Date.now() + minutes * 60 * 1000).toISOString();

    if (!editingSpotId) {
      const { data: activeOwnedSpots, error: activeOwnedSpotsError } = await supabase
        .from("spots")
        .select("id, status, address, available_until")
        .eq("owner_id", userId)
        .in("status", ["available", "claimed"]);

      if (activeOwnedSpotsError) {
        Alert.alert("Spot check error", activeOwnedSpotsError.message);
        return;
      }

      const activeOwnedSpot = (activeOwnedSpots ?? []).find((spot) => {
        if (spot.status === "claimed") return true;
        return getRemainingSeconds(spot.available_until, Date.now()) > 0;
      });

      if (activeOwnedSpot) {
        Alert.alert(
          "Active spot already listed",
          "You can only have one active listed spot at a time. Edit, delete, complete, or wait for your current spot to expire before listing another."
        );
        navigate("history");
        return;
      }
    }

    if (editingSpotId) {
      const { data, error } = await supabase
        .from("spots")
        .update({
          lat: spotCoordinate.latitude,
          lng: spotCoordinate.longitude,
          address: spotAddress.trim(),
          size: ownerSpotSize,
          payout_amount: price,
          availability_minutes: minutes,
          available_until: availableUntil,
          owner_last_lat: ownerCoordinate.latitude,
          owner_last_lng: ownerCoordinate.longitude,
        })
        .eq("id", editingSpotId)
        .eq("owner_id", userId)
        .eq("status", "available")
        .select("*")
        .single();

      if (error) {
        Alert.alert("Update spot error", error.message);
        return;
      }

      setSpots((prev) => prev.map((spot) => (spot.id === data.id ? (data as Spot) : spot)));
      resetSpotForm();

      Alert.alert("Spot updated", "Your parking spot was updated.");
      navigate("history");
      return;
    }

    const { data, error } = await supabase
      .from("spots")
      .insert({
        owner_id: userId,
        lat: spotCoordinate.latitude,
        lng: spotCoordinate.longitude,
        address: spotAddress.trim(),
        size: ownerSpotSize,
        status: "available",
        payout_amount: price,
        availability_minutes: minutes,
        available_until: availableUntil,
        owner_last_lat: ownerCoordinate.latitude,
        owner_last_lng: ownerCoordinate.longitude,
      })
      .select("*")
      .single();

    if (error) {
      Alert.alert("List spot error", error.message);
      return;
    }

    setSpots((prev) => [data as Spot, ...prev]);
    resetSpotForm();

    Alert.alert("Spot listed", `Your ${ownerSpotSize} spot is available for ${minutes} min.`);
    navigate("market");
  }

  function startEditSpot(spot: Spot) {
    if (spot.status !== "available") {
      Alert.alert("Cannot edit", "Only available spots can be edited.");
      return;
    }

    setEditingSpotId(spot.id);
    setSpotAddress(spot.address ?? "");
    setSpotCoordinate({
      latitude: spot.lat,
      longitude: spot.lng,
    });
    setOwnerSpotSize(spot.size);
    setSpotAvailabilityMinutes(spot.availability_minutes ?? 10);
    navigate("list");

    setTimeout(() => {
      moveCamera({ latitude: spot.lat, longitude: spot.lng }, 16);
    }, 250);
  }

  async function deleteSpot(spot: Spot) {
    if (spot.status !== "available") {
      Alert.alert("Cannot delete", "Only available spots can be deleted.");
      return;
    }

    Alert.alert("Delete spot", "Remove this parking spot from the live market?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const { data, error } = await supabase
            .from("spots")
            .update({ status: "expired" })
            .eq("id", spot.id)
            .eq("owner_id", userId)
            .eq("status", "available")
            .select("*")
            .single();

          if (error) {
            Alert.alert("Delete error", error.message);
            return;
          }

          setSpots((prev) => prev.map((s) => (s.id === spot.id ? (data as Spot) : s)));

          if (editingSpotId === spot.id) resetSpotForm();

          Alert.alert("Spot deleted", "The spot has been removed.");
        },
      },
    ]);
  }

  async function expireOldOwnedSpots() {
    const expiredOwnedSpots = spots.filter(
      (spot) =>
        spot.owner_id === userId &&
        spot.status === "available" &&
        getRemainingSeconds(spot.available_until, Date.now()) === 0
    );

    for (const spot of expiredOwnedSpots) {
      await supabase
        .from("spots")
        .update({ status: "expired" })
        .eq("id", spot.id)
        .eq("owner_id", userId)
        .eq("status", "available");
    }

    if (expiredOwnedSpots.length > 0) await loadSpots();
  }

  async function expireOwnedSpotsWhenAway() {
    if (!currentCoordinate) return;

    const awayOwnedSpots = spots.filter((spot) => {
      if (spot.owner_id !== userId || spot.status !== "available") return false;

      const kmAway = distanceKm(currentCoordinate, { latitude: spot.lat, longitude: spot.lng });
      return kmAway > OWNER_AWAY_THRESHOLD_KM;
    });

    for (const spot of awayOwnedSpots) {
      await supabase
        .from("spots")
        .update({ status: "expired" })
        .eq("id", spot.id)
        .eq("owner_id", userId)
        .eq("status", "available");
    }

    if (awayOwnedSpots.length > 0) await loadSpots();
  }

  async function claimSpot(spot: Spot) {
    if (!activeCar) {
      Alert.alert("No car selected", "Add and select a car first.");
      return;
    }

    if (!activeCar.license_plate) {
      Alert.alert("License plate required", "Add a license plate to your selected car first.");
      navigate("cars");
      return;
    }

    if (spot.owner_id === userId) {
      Alert.alert("Not allowed", "You cannot claim your own listed spot.");
      return;
    }

    if (claimedSpotId) {
      Alert.alert("Already claimed", "You already have an active claimed spot.");
      return;
    }

    if (!isCompatible(activeCar.size, spot.size)) {
      Alert.alert("Car too large", "Your selected car is too large for this spot.");
      return;
    }

    const remainingSeconds = getRemainingSeconds(spot.available_until, Date.now());
    if (remainingSeconds <= 0) {
      Alert.alert("Spot expired", "This spot is no longer available.");
      await loadSpots();
      return;
    }

    const driverCoordinate = currentCoordinate ?? (await getCurrentLocationCoordinate());
    if (driverCoordinate) {
      const eta = estimateDriveMinutes(
        distanceKm(driverCoordinate, { latitude: spot.lat, longitude: spot.lng })
      );
      const remainingMinutes = remainingSeconds / 60;

      if (eta > remainingMinutes) {
        Alert.alert(
          "Not enough time",
          "This spot may expire before you arrive. Choose a spot with more time remaining."
        );
        return;
      }
    }

    const { data: updatedSpot, error: spotError } = await supabase
      .from("spots")
      .update({
        status: "claimed",
        claimed_by: userId,
      })
      .eq("id", spot.id)
      .eq("status", "available")
      .is("claimed_by", null)
      .select("*")
      .maybeSingle();

    if (spotError) {
      Alert.alert("Claim error", spotError.message);
      return;
    }

    if (!updatedSpot) {
      Alert.alert("Too late", "This spot has already been claimed.");
      await loadSpots();
      return;
    }

    const price = Number(updatedSpot.payout_amount);

    const { data: handoff, error: handoffError } = await supabase
      .from("handoffs")
      .insert({
        spot_id: updatedSpot.id,
        owner_id: updatedSpot.owner_id,
        driver_id: userId,
        price,
        status: "claimed",
        code: createCode(),
        driver_car_make: activeCar.make,
        driver_car_model: activeCar.model,
        driver_car_year: activeCar.year,
        driver_car_color: activeCar.color,
        driver_license_plate_masked: maskLicensePlate(activeCar.license_plate),
      })
      .select("*")
      .single();

    if (handoffError) {
      Alert.alert("Handoff error", handoffError.message);
      return;
    }

    setSpots((prev) =>
      prev.map((s) => (s.id === updatedSpot.id ? (updatedSpot as Spot) : s))
    );

    setHandoffs((prev) => [handoff as Handoff, ...prev]);

    await sendPushNotificationToUser(
      updatedSpot.owner_id,
      "Your spot was claimed",
      "A driver claimed your parking spot. Open Spottero to view the handoff.",
      { screen: "active", handoffId: handoff.id }
    );

    setNavigating(true);

    const spotRegion = {
      latitude: updatedSpot.lat,
      longitude: updatedSpot.lng,
      latitudeDelta: 0.008,
      longitudeDelta: 0.008,
    };

    setRegion(spotRegion);
    moveCamera(spotRegion, 16);

    Alert.alert("Spot claimed", "Spot reserved for beta testing.");
    navigate("active");
  }

  async function openSpotInMaps(spot: Spot | undefined) {
    if (!spot) {
      Alert.alert("Map unavailable", "Spot location is not available.");
      return;
    }

    const url = `https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lng}`;

    const canOpen = await Linking.canOpenURL(url);

    if (!canOpen) {
      Alert.alert("Map unavailable", "Could not open maps on this device.");
      return;
    }

    await Linking.openURL(url);
  }

  async function cancelHandoff(handoff: Handoff) {
    const isParticipant = handoff.driver_id === userId || handoff.owner_id === userId;
    const isDriver = handoff.driver_id === userId;

    if (!isParticipant) {
      Alert.alert("Cancel unavailable", "Only the driver or owner can cancel this handoff.");
      return;
    }

    const title = isDriver ? "Cancel claim" : "Cancel handoff";
    const message = isDriver
      ? "Cancel your claim? The spot owner will be notified and can re-advertise the spot."
      : "Cancel this handoff and remove the spot from the live market?";

    Alert.alert(title, message, [
      { text: "Keep it", style: "cancel" },
      {
        text: isDriver ? "Cancel claim" : "Cancel handoff",
        style: "destructive",
        onPress: async () => {
          setNavigating(false);

          const { data, error } = await supabase
            .from("handoffs")
            .update({
              status: "cancelled",
              completed_at: new Date().toISOString(),
            })
            .eq("id", handoff.id)
            .in("status", ["claimed", "arrived"])
            .select("*")
            .single();

          if (error) {
            Alert.alert("Cancel error", error.message);
            return;
          }

          await supabase
            .from("spots")
            .update({
              status: "expired",
              claimed_by: null,
            })
            .eq("id", handoff.spot_id);

          setHandoffs((prev) =>
            prev.map((h) => (h.id === handoff.id ? (data as Handoff) : h))
          );

          await loadSpots();
          await loadHandoffs();

          const otherUserId = handoff.driver_id === userId ? handoff.owner_id : handoff.driver_id;
          await sendPushNotificationToUser(
            otherUserId,
            isDriver ? "Claim cancelled" : "Handoff cancelled",
            isDriver
              ? "The driver cancelled their claim. You can re-advertise the spot from the Active tab."
              : "The active parking handoff was cancelled.",
            { screen: "active", handoffId: handoff.id }
          );

          Alert.alert(
            isDriver ? "Claim cancelled" : "Handoff cancelled",
            isDriver
              ? "Your claim was cancelled. The owner has been notified."
              : "The handoff has been cancelled."
          );
        },
      },
    ]);
  }

  async function cancelAndPrepareRelist(handoff: Handoff, spot: Spot | undefined) {
    if (!spot) {
      Alert.alert("Spot unavailable", "Could not load the original spot details.");
      return;
    }

    if (handoff.owner_id !== userId) {
      Alert.alert("Owner only", "Only the spot owner can re-advertise this spot.");
      return;
    }

    Alert.alert(
      "Re-advertise spot",
      "Cancel this handoff and open the listing form again?",
      [
        { text: "No", style: "cancel" },
        {
          text: "Yes",
          style: "destructive",
          onPress: async () => {
            setNavigating(false);

            const { error } = await supabase
              .from("handoffs")
              .update({
                status: "cancelled",
                completed_at: new Date().toISOString(),
              })
              .eq("id", handoff.id)
              .eq("owner_id", userId)
              .in("status", ["claimed", "arrived"]);

            if (error) {
              Alert.alert("Cancel error", error.message);
              return;
            }

            await supabase
              .from("spots")
              .update({ status: "expired", claimed_by: null })
              .eq("id", handoff.spot_id);

            await loadHandoffs();
            await loadSpots();

            setEditingSpotId(null);
            setSpotAddress(spot.address ?? "");
            setSpotCoordinate({ latitude: spot.lat, longitude: spot.lng });
            setOwnerSpotSize(spot.size);
            setSpotAvailabilityMinutes(spot.availability_minutes ?? 10);
            navigate("list");

            Alert.alert("Ready to re-advertise", "Choose the new availability time and list the spot again.");
          },
        },
      ]
    );
  }

  function prepareRelistCancelledSpot(handoff: Handoff, spot: Spot | undefined) {
    if (!spot) {
      Alert.alert("Spot unavailable", "Could not load the original spot details.");
      return;
    }

    if (handoff.owner_id !== userId) {
      Alert.alert("Owner only", "Only the spot owner can re-advertise this spot.");
      return;
    }

    setEditingSpotId(null);
    setSpotAddress(spot.address ?? "");
    setSpotCoordinate({ latitude: spot.lat, longitude: spot.lng });
    setOwnerSpotSize(spot.size);
    setSpotAvailabilityMinutes(spot.availability_minutes ?? 10);
    navigate("list");

    setTimeout(() => {
      moveCamera({ latitude: spot.lat, longitude: spot.lng }, 16);
    }, 250);
  }

  async function markArrived(handoffId: string) {
    setNavigating(false);

    const { data, error } = await supabase
      .from("handoffs")
      .update({ status: "arrived", owner_timeout_warning: false })
      .eq("id", handoffId)
      .eq("driver_id", userId)
      .eq("status", "claimed")
      .select("*")
      .single();

    if (error) {
      Alert.alert("Arrival error", error.message);
      return;
    }

    setHandoffs((prev) => prev.map((h) => (h.id === handoffId ? (data as Handoff) : h)));

    await sendPushNotificationToUser(
      (data as Handoff).owner_id,
      "Driver arrived",
      "The driver marked themselves as arrived. Confirm the handoff when ready.",
      { screen: "active", handoffId }
    );
  }

  async function completeHandoff(handoff: Handoff) {
    if (handoff.owner_id !== userId) {
      Alert.alert("Owner confirmation required", "Only the spot owner can complete the handoff.");
      return;
    }

    if (handoff.status !== "arrived") {
      Alert.alert("Driver not arrived", "The driver must mark themselves as arrived first.");
      return;
    }

    setNavigating(false);

    const { data, error } = await supabase
      .from("handoffs")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
      })
      .eq("id", handoff.id)
      .eq("owner_id", userId)
      .eq("status", "arrived")
      .select("*")
      .single();

    if (error) {
      Alert.alert("Complete error", error.message);
      return;
    }

    await supabase.from("spots").update({ status: "completed" }).eq("id", handoff.spot_id);

    setHandoffs((prev) => prev.map((h) => (h.id === handoff.id ? (data as Handoff) : h)));
    await loadSpots();
    await loadTrustStatsForUsers([handoff.owner_id, handoff.driver_id]);

    await sendPushNotificationToUser(
      handoff.driver_id,
      "Handoff complete",
      "The owner confirmed the handoff. You can now rate this experience.",
      { screen: "history", handoffId: handoff.id }
    );

    Alert.alert("Handoff complete", "The handoff was completed.");
  }

  async function updateProfile() {
    const { error } = await supabase
      .from("profiles")
      .update({
        name,
        subscription_active: subscriptionActive,
      })
      .eq("id", userId);

    if (error) Alert.alert("Profile error", error.message);
    else Alert.alert("Profile saved", "Your profile was updated.");
  }


  async function openFeedbackEmail() {
    const subject = encodeURIComponent("Spottero beta feedback");
    const body = encodeURIComponent(
      `Hi Spottero team,\n\nMy feedback:\n\n${feedbackMessage || ""}\n\nUser: ${session.user.email ?? userId}`
    );
    const url = `mailto:spottero.app@gmail.com?subject=${subject}&body=${body}`;

    const canOpen = await Linking.canOpenURL(url);
    if (!canOpen) {
      Alert.alert("Email unavailable", "Please email us directly at spottero.app@gmail.com.");
      return;
    }

    await Linking.openURL(url);
  }

  async function submitFeedback() {
    const message = feedbackMessage.trim();

    if (!message) {
      Alert.alert("Feedback empty", "Tell us what you noticed, what broke, or what would make Spottero better.");
      return;
    }

    setSendingFeedback(true);

    const { error } = await supabase.from("feedback").insert({
      user_id: userId,
      email: session.user.email,
      message,
    });

    setSendingFeedback(false);

    if (error) {
      Alert.alert(
        "Feedback not saved",
        "We could not save this inside the app. You can still email it to spottero.app@gmail.com."
      );
      return;
    }

    setFeedbackMessage("");
    Alert.alert("Thank you", "Your feedback was sent.");
  }

  function showBetaTerms() {
    Alert.alert(
      "Spottero Beta Terms",
      "Spottero is currently a free beta. Listings are user-generated and parking availability is not guaranteed. Users are responsible for checking signs, local laws, private-property rules, safety, and whether a spot is legally usable. Do not list illegal, unsafe, restricted, or unavailable spaces. Spottero may remove unsafe or abusive use."
    );
  }

  function showBetaPrivacy() {
    Alert.alert(
      "Privacy Notice",
      "Spottero uses account data, vehicle data, approximate location, listed spot locations, handoff activity, push tokens, and feedback to operate and improve the beta. Location/vehicle details may be visible to the relevant owner or driver during a handoff."
    );
  }

  async function refreshData() {
    await loadInitialData();
    Alert.alert("Refreshed", "Latest data loaded.");
  }

  async function logout() {
    await supabase.auth.signOut();
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <View style={styles.fixedHeader}>
        <View>
          <Text style={styles.title}>Spottero</Text>
          <Text style={styles.headerSubtitle}>
            {screen === "market"
              ? "Find parking nearby"
              : screen === "active"
              ? "Current handoff"
              : screen === "list"
              ? "Share your spot"
              : screen === "cars"
              ? "Your vehicles"
              : screen === "account"
              ? "Profile & trust"
              : screen === "wallet"
              ? "Beta"
              : "Activity"}
          </Text>
        </View>
        <Pressable style={styles.headerPill} onPress={refreshData}>
          <Text style={styles.headerPillText}>Refresh</Text>
        </Pressable>
      </View>

      <ScrollView style={styles.screenScroller} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {loadingData && <Text style={styles.meta}>Loading latest data…</Text>}
        {lastLiveUpdate && <Text style={styles.liveMeta}>Synced {lastLiveUpdate}</Text>}

        {screen === "market" && (
          <View style={styles.marketStage}>
            <View style={styles.mapWrapper}>
              <Mapbox.MapView
                style={styles.map}
                styleURL={Mapbox.StyleURL.Street}
                logoEnabled={false}
                attributionEnabled={false}
                onDidFinishLoadingMap={() => setMapReady(true)}
              >
                <Mapbox.Camera
                  ref={cameraRef}
                  centerCoordinate={[region.longitude, region.latitude]}
                  zoomLevel={14}
                  animationDuration={800}
                />

                <Mapbox.UserLocation visible />

                {destinationCoordinate ? (
                  <Mapbox.PointAnnotation
                    id="destination"
                    coordinate={[destinationCoordinate.longitude, destinationCoordinate.latitude]}
                  >
                    <PremiumMarker variant="destination" />
                  </Mapbox.PointAnnotation>
                ) : (
                  <Mapbox.PointAnnotation
                    id="search-area"
                    coordinate={[region.longitude, region.latitude]}
                  >
                    <PremiumMarker variant="destination" />
                  </Mapbox.PointAnnotation>
                )}

                {activeMapSpots.map((spot) => (
                  <Mapbox.PointAnnotation
                    key={spot.id}
                    id={`spot-${spot.id}`}
                    coordinate={[spot.lng, spot.lat]}
                  >
                    <PremiumMarker
                      variant={spot.status === "available" ? "available" : "claimed"}
                      label="P"
                    />
                  </Mapbox.PointAnnotation>
                ))}
              </Mapbox.MapView>

              <View style={styles.floatingSearchCard}>
                <Text style={styles.searchEyebrow}>Where are you heading?</Text>
                <TextInput
                  value={destination}
                  onChangeText={(text) => {
                    setDestination(text);
                    setSelectedDestination(null);
                    setDestinationCoordinate(null);
                  }}
                  placeholder="Search destination"
                  placeholderTextColor="#8A8A8A"
                  style={styles.inputNoMargin}
                />

                <Pressable style={styles.locationShortcutButton} onPress={useCurrentLocationAsDestination}>
                  <Text style={styles.locationShortcutText}>Use current location</Text>
                </Pressable>

                {searchingDestination && (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator />
                    <Text style={styles.loadingText}>Searching…</Text>
                  </View>
                )}

                {destinationResults.length > 0 && (
                  <View style={styles.resultsBox}>
                    {destinationResults.map((result) => (
                      <Pressable
                        key={result.id}
                        style={styles.resultItem}
                        onPress={() => selectDestination(result)}
                      >
                        <Text style={styles.resultText}>{result.place_name}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                <Pressable style={styles.primaryButtonCompact} onPress={searchParking}>
                  <Text style={styles.primaryButtonText}>Search parking</Text>
                </Pressable>
              </View>

              <Pressable style={styles.locateButton} onPress={locateMe}>
                <Text style={styles.locateButtonText}>⌖</Text>
              </Pressable>
            </View>

            <View style={styles.marketSheet}>
              <View style={styles.sheetHandle} />

              <View style={styles.sheetHeaderRow}>
                <View>
                  <Text style={styles.sheetTitle}>
                    {compatibleSpots.length > 0
                      ? `${compatibleSpots.length} spots nearby`
                      : "No spots yet"}
                  </Text>
                  <Text style={styles.sheetSubtitle}>{searchInfoText}</Text>
                </View>
                <View style={styles.sheetBadge}>
                  <Text style={styles.sheetBadgeText}>
                    {activeCar ? activeCar.size : "Car"}
                  </Text>
                </View>
              </View>

              <View style={styles.statusGrid}>
                <View style={styles.statusChip}>
                  <Text style={styles.statusValue}>
                    {selectedDestination ? "Ready" : "Select"}
                  </Text>
                  <Text style={styles.statusLabel}>Destination</Text>
                </View>
                <View style={styles.statusChip}>
                  <Text style={styles.statusValue}>
                    {locationReady ? "Live" : "Demo"}
                  </Text>
                  <Text style={styles.statusLabel}>Location</Text>
                </View>
                <View style={styles.statusChip}>
                  <Text style={styles.statusValue}>
                    {activeCar ? maskLicensePlate(activeCar.license_plate) : "None"}
                  </Text>
                  <Text style={styles.statusLabel}>Active car</Text>
                </View>
              </View>

              {navigating && (
                <View style={styles.successBanner}>
                  <Text style={styles.successBannerText}>Navigating to your claimed spot</Text>
                </View>
              )}

              {compatibleSpots.length === 0 ? (
                <View style={styles.emptyStateCard}>
                  <Text style={styles.emptyStateTitle}>No compatible live spots</Text>
                  <Text style={styles.empty}>
                    Spots appear when they are close enough and will still be available when you arrive.
                  </Text>
                </View>
              ) : (
                compatibleSpots.map((spot) => {
                  const driverTarget = currentCoordinate ?? {
                    latitude: region.latitude,
                    longitude: region.longitude,
                  };
                  const destinationTarget = destinationCoordinate ?? driverTarget;
                  const kmFromDestination = distanceKm(destinationTarget, {
                    latitude: spot.lat,
                    longitude: spot.lng,
                  });
                  const kmToSpot = distanceKm(driverTarget, {
                    latitude: spot.lat,
                    longitude: spot.lng,
                  });
                  const etaMinutes = estimateDriveMinutes(kmToSpot);
                  const remainingSeconds = getRemainingSeconds(spot.available_until, nowTick);

                  return (
                    <View
                      key={spot.id}
                      style={[styles.proSpotCard, spot.id === bestSpotId && styles.proSpotCardBest]}
                    >
                      <View style={styles.proSpotHeader}>
                        <View style={styles.proSpotTextBlock}>
                          {spot.id === bestSpotId && (
                            <Text style={styles.recommendedTag}>Recommended</Text>
                          )}
                          <Text style={styles.proSpotEta}>{etaMinutes} min away</Text>
                          <Text style={styles.proSpotAddress} numberOfLines={1}>
                            {spot.address ?? "Address unavailable"}
                          </Text>
                        </View>

                        <View style={styles.pricePill}>
                          <Text style={styles.pricePillText}>Free beta</Text>
                        </View>
                      </View>

                      <View style={styles.proSpotMetricsRow}>
                        <View style={styles.metricPill}>
                          <Text style={styles.metricPillText}>{formatCountdown(remainingSeconds)} left</Text>
                        </View>
                        <View style={styles.metricPill}>
                          <Text style={styles.metricPillText}>{kmFromDestination} km from destination</Text>
                        </View>
                        <View style={styles.metricPill}>
                          <Text style={styles.metricPillText}>{spot.size}</Text>
                        </View>
                      </View>

                      <Pressable style={styles.primaryButtonSmall} onPress={() => claimSpot(spot)}>
                        <Text style={styles.primaryButtonText}>Claim spot</Text>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </View>
          </View>
        )}

        {screen === "list" && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              {editingSpotId ? "Edit parking spot" : "List your parking spot"}
            </Text>

      
            <Text style={styles.helpText}>
              You must be at the parking spot when listing it. The listing expires automatically after the time you select, or if your GPS location moves away from the spot.
            </Text>

            {editingSpotId && (
              <Text style={styles.warningText}>
                Editing mode: only available spots can be updated.
              </Text>
            )}

            <Text style={styles.label}>Exact address</Text>

            <TextInput
              value={spotAddress}
              onChangeText={(text) => {
                setSpotAddress(text);
                setSpotCoordinate(null);
              }}
              placeholder="Search exact parking address"
              placeholderTextColor="#8b93a7"
              style={styles.input}
            />

            <Pressable style={styles.locationShortcutButton} onPress={useCurrentLocationAsSpot}>
              <Text style={styles.locationShortcutText}>Use my current spot</Text>
            </Pressable>

            {searchingSpotAddress && (
              <View style={styles.loadingRow}>
                <ActivityIndicator />
                <Text style={styles.loadingText}>Searching address...</Text>
              </View>
            )}

            {spotAddressResults.length > 0 && (
              <View style={styles.resultsBox}>
                {spotAddressResults.map((result) => (
                  <Pressable
                    key={result.id}
                    style={styles.resultItem}
                    onPress={() => selectSpotAddress(result)}
                  >
                    <Text style={styles.resultText}>{result.place_name}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <Text style={styles.meta}>Address: {spotCoordinate ? "Selected" : "Not selected"}</Text>

            <Text style={styles.label}>Spot size</Text>

            <View style={styles.row}>
              {(["small", "medium", "large"] as CarSize[]).map((size) => (
                <Pressable
                  key={size}
                  onPress={() => setOwnerSpotSize(size)}
                  style={[styles.chip, ownerSpotSize === size && styles.chipActive]}
                >
                  <Text style={[styles.chipText, ownerSpotSize === size && styles.chipTextActive]}>{size}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Available for</Text>

            <View style={styles.row}>
              {([1, 5, 10, 15, 20, 30] as number[]).map((minutes) => (
                <Pressable
                  key={minutes}
                  onPress={() => setSpotAvailabilityMinutes(minutes)}
                  style={[styles.chip, spotAvailabilityMinutes === minutes && styles.chipActive]}
                >
                  <Text style={[styles.chipText, spotAvailabilityMinutes === minutes && styles.chipTextActive]}>{minutes} min</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              value={String(spotAvailabilityMinutes)}
              onChangeText={(text) => setSpotAvailabilityMinutes(clampAvailabilityMinutes(Number(text)))}
              placeholder="Minutes available, 1-30"
              placeholderTextColor="#8b93a7"
              keyboardType="number-pad"
              style={styles.input}
            />

            <Pressable style={styles.primaryButton} onPress={listMySpot}>
              <Text style={styles.primaryButtonText}>
                {editingSpotId ? "Update Spot" : "List Spot"}
              </Text>
            </Pressable>

            {editingSpotId && (
              <Pressable style={styles.secondaryButton} onPress={resetSpotForm}>
                <Text style={styles.secondaryButtonText}>Cancel Editing</Text>
              </Pressable>
            )}
          </View>
        )}

        {screen === "history" && (
          <>
            <Text style={styles.sectionTitle}>History</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>My Listed Spots</Text>

              {myListedSpots.length === 0 ? (
                <Text style={styles.empty}>No listed spots yet.</Text>
              ) : (
                myListedSpots.map((spot) => {
                  const remainingSeconds = getRemainingSeconds(spot.available_until, nowTick);

                  return (
                    <View key={spot.id} style={styles.historyItem}>
                      <Text style={styles.cardText}>Address: {spot.address ?? "No address saved"}</Text>
                      <Text style={styles.cardText}>Size: {spot.size}</Text>
                      <Text style={styles.cardText}>Status: {spot.status}</Text>
                      {spot.status === "available" && (
                        <Text style={styles.timerText}>
                          Time left: {formatCountdown(remainingSeconds)}
                        </Text>
                      )}
                      <Text style={styles.cardText}>
                        Listed: {new Date(spot.created_at).toLocaleString()}
                      </Text>

                      {spot.status === "available" && (
                        <View style={styles.actionRow}>
                          <Pressable style={styles.primaryButtonHalf} onPress={() => startEditSpot(spot)}>
                            <Text style={styles.primaryButtonText}>Edit</Text>
                          </Pressable>

                          <Pressable style={styles.dangerButtonHalf} onPress={() => deleteSpot(spot)}>
                            <Text style={styles.primaryButtonText}>Delete</Text>
                          </Pressable>
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Claimed History</Text>

              {claimedHistory.length === 0 ? (
                <Text style={styles.empty}>No successfully claimed spots yet.</Text>
              ) : (
                claimedHistory.map((handoff) => {
                  const spot = spots.find((s) => s.id === handoff.spot_id);

                  return (
                    <View key={handoff.id} style={styles.historyItem}>
                      <Text style={styles.cardText}>
                        Address: {spot?.address ?? "Address unavailable"}
                      </Text>
                      <Text style={styles.cardText}>Code: {handoff.code}</Text>
                      <Text style={styles.cardText}>Status: {handoff.status}</Text>
                      <Text style={styles.cardText}>
                        Completed:{" "}
                        {handoff.completed_at
                          ? new Date(handoff.completed_at).toLocaleString()
                          : "Not recorded"}
                      </Text>
                      {renderRatingButtons(handoff)}
                    </View>
                  );
                })
              )}
            </View>
          </>
        )}

        {screen === "active" && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Active Claim</Text>

            {!activeHandoff ? (
              <>
                <Text style={styles.empty}>No active claim right now.</Text>
                <Text style={styles.helpText}>
                  When you claim a spot or another driver claims your listed spot, the active handoff details will appear here.
                </Text>

                {activeOwnedAvailableSpot && (
                  <View style={styles.inlinePanel}>
                    <Text style={styles.cardTitle}>Your active listed spot</Text>
                    <Text style={styles.cardText}>
                      {activeOwnedAvailableSpot.address ?? "No address saved"}
                    </Text>
                    <Text style={styles.cardText}>Size: {activeOwnedAvailableSpot.size}</Text>
                    <Text style={styles.timerText}>
                      Time left: {formatCountdown(getRemainingSeconds(activeOwnedAvailableSpot.available_until, nowTick))}
                    </Text>

                    <View style={styles.actionRow}>
                      <Pressable style={styles.primaryButtonHalf} onPress={() => startEditSpot(activeOwnedAvailableSpot)}>
                        <Text style={styles.primaryButtonText}>Edit</Text>
                      </Pressable>

                      <Pressable style={styles.dangerButtonHalf} onPress={() => deleteSpot(activeOwnedAvailableSpot)}>
                        <Text style={styles.primaryButtonText}>Delete</Text>
                      </Pressable>
                    </View>
                  </View>
                )}

                {latestCancelledOwnerHandoff && latestCancelledOwnerSpot && (
                  <View style={styles.warningBox}>
                    <Text style={styles.warningText}>
                      A driver cancelled their claim. You can re-advertise the original spot with a new availability time.
                    </Text>
                    <Pressable
                      style={styles.primaryButtonCompact}
                      onPress={() => prepareRelistCancelledSpot(latestCancelledOwnerHandoff, latestCancelledOwnerSpot)}
                    >
                      <Text style={styles.primaryButtonText}>Relist spot</Text>
                    </Pressable>
                  </View>
                )}
              </>
            ) : (() => {
              const spot = spots.find((s) => s.id === activeHandoff.spot_id);
              const isDriver = activeHandoff.driver_id === userId;
              const isOwner = activeHandoff.owner_id === userId;
              const remainingSeconds = getRemainingSeconds(spot?.available_until ?? null, nowTick);

              return (
                <>
                  <View style={styles.activeClaimHeader}>
                    <CarAvatar
                      color={activeHandoff.driver_car_color}
                      size={spot?.size ?? "medium"}
                    />

                    <View style={styles.activeClaimHeaderText}>
                      <Text style={styles.cardTitle}>
                        {isDriver ? "Your claimed spot" : "Driver arriving"}
                      </Text>
                      <Text style={styles.cardText}>
                        Role: {isDriver ? "Driver" : isOwner ? "Owner" : "Participant"}
                      </Text>
                      {renderTrustStats(isDriver ? activeHandoff.owner_id : activeHandoff.driver_id, isDriver ? "Owner trust" : "Driver trust")}
                    </View>
                  </View>

                  <Text style={styles.label}>Address</Text>
                  <Text style={styles.cardText}>{spot?.address ?? "Address unavailable"}</Text>

                  {spot?.available_until && activeHandoff.status === "claimed" && (
                    <Text style={styles.timerText}>
                      Time left: {formatCountdown(remainingSeconds)}
                    </Text>
                  )}

                  <Text style={styles.label}>Driver car</Text>
                  <Text style={styles.cardText}>
                    {(activeHandoff.driver_car_color ?? "").trim()}{" "}
                    {(activeHandoff.driver_car_year ?? "").trim()}{" "}
                    {(activeHandoff.driver_car_make ?? "").trim()}{" "}
                    {(activeHandoff.driver_car_model ?? "").trim()}
                  </Text>
                  <Text style={styles.cardText}>
                    Plate: {activeHandoff.driver_license_plate_masked ?? "Not available"}
                  </Text>

                  {spot && <Text style={styles.cardText}>Spot size: {spot.size}</Text>}
                  <Text style={styles.cardText}>Status: {activeHandoff.status}</Text>
                  {activeHandoff.driver_eta_minutes !== null && activeHandoff.status === "claimed" && (
                    <Text style={styles.cardText}>Driver ETA: about {activeHandoff.driver_eta_minutes} min</Text>
                  )}
                  {activeHandoff.driver_last_moved_at && activeHandoff.status === "claimed" && (
                    <Text style={styles.cardText}>
                      Last driver movement: {new Date(activeHandoff.driver_last_moved_at).toLocaleTimeString()}
                    </Text>
                  )}

                  {isOwner && activeHandoff.status === "claimed" && activeHandoff.owner_timeout_warning && (
                    <View style={styles.warningBox}>
                      <Text style={styles.warningText}>
                        Driver appears not to be moving. You can cancel and re-advertise this spot.
                      </Text>
                      <Pressable
                        style={styles.dangerButton}
                        onPress={() => cancelAndPrepareRelist(activeHandoff, spot)}
                      >
                        <Text style={styles.primaryButtonText}>Cancel & re-advertise</Text>
                      </Pressable>
                    </View>
                  )}

                  <View style={styles.codeBox}>
                    <Text style={styles.codeLabel}>Handoff code</Text>
                    <Text style={styles.codeValue}>{activeHandoff.code}</Text>
                  </View>

                  {spot && (
                    <Pressable
                      style={styles.secondaryButton}
                      onPress={() => openSpotInMaps(spot)}
                    >
                      <Text style={styles.secondaryButtonText}>Open in Maps</Text>
                    </Pressable>
                  )}

                  {activeHandoff.status === "claimed" && isDriver && (
                    <Pressable
                      style={styles.primaryButton}
                      onPress={() => markArrived(activeHandoff.id)}
                    >
                      <Text style={styles.primaryButtonText}>I arrived</Text>
                    </Pressable>
                  )}

                  {activeHandoff.status === "claimed" && isOwner && (
                    <Text style={styles.helpText}>
                      Waiting for the driver to arrive. Ask them for the handoff code when they reach the spot.
                    </Text>
                  )}

                  {activeHandoff.status === "arrived" && isDriver && (
                    <Text style={styles.helpText}>
                      You marked yourself as arrived. The spot owner must confirm and complete the handoff.
                    </Text>
                  )}

                  {activeHandoff.status === "arrived" && isOwner && (
                    <Pressable
                      style={styles.primaryButton}
                      onPress={() => completeHandoff(activeHandoff)}
                    >
                      <Text style={styles.primaryButtonText}>Confirm & complete</Text>
                    </Pressable>
                  )}

                  {(activeHandoff.status === "claimed" || activeHandoff.status === "arrived") && (
                    <Pressable
                      style={styles.dangerButton}
                      onPress={() => cancelHandoff(activeHandoff)}
                    >
                      <Text style={styles.primaryButtonText}>
                        {isDriver ? "Cancel claim" : "Cancel handoff"}
                      </Text>
                    </Pressable>
                  )}
                </>
              );
            })()}
          </View>
        )}

        {screen === "handoffs" && (
          <>
            <Text style={styles.sectionTitle}>Handoffs</Text>

            {handoffs.length === 0 ? (
              <Text style={styles.empty}>No handoffs yet.</Text>
            ) : (
              handoffs.map((handoff) => {
                const spot = spots.find((s) => s.id === handoff.spot_id);

                return (
                  <View key={handoff.id} style={styles.card}>
                    <Text style={styles.cardTitle}>Handoff</Text>
                    <Text style={styles.cardText}>Status: {handoff.status}</Text>
                    <Text style={styles.cardText}>Code: {handoff.code}</Text>
                    <Text style={styles.cardText}>
                      Role: {handoff.driver_id === userId ? "Driver" : "Owner"}
                    </Text>

                    {handoff.owner_id === userId && (
                      <>
                        <Text style={styles.cardText}>
                          Driver car: {handoff.driver_car_color ?? ""} {handoff.driver_car_year ?? ""} {handoff.driver_car_make ?? ""} {handoff.driver_car_model ?? ""}
                        </Text>
                        <Text style={styles.cardText}>
                          Driver plate: {handoff.driver_license_plate_masked ?? "Not available"}
                        </Text>
                      </>
                    )}

                    {spot && (
                      <>
                        <Text style={styles.cardText}>Address: {spot.address ?? "No address saved"}</Text>
                        <Text style={styles.cardText}>Spot size: {spot.size}</Text>
                      </>
                    )}

                    {spot && (
                      <Pressable
                        style={styles.secondaryButton}
                        onPress={() => openSpotInMaps(spot)}
                      >
                        <Text style={styles.secondaryButtonText}>Open in Maps</Text>
                      </Pressable>
                    )}

                    {handoff.status === "claimed" && handoff.driver_id === userId && (
                      <Pressable
                        style={styles.primaryButtonSmall}
                        onPress={() => markArrived(handoff.id)}
                      >
                        <Text style={styles.primaryButtonText}>I arrived</Text>
                      </Pressable>
                    )}

                    {handoff.status === "claimed" && handoff.driver_eta_minutes !== null && (
                      <Text style={styles.cardText}>Driver ETA: about {handoff.driver_eta_minutes} min</Text>
                    )}

                    {handoff.status === "claimed" && handoff.owner_id === userId && handoff.owner_timeout_warning && spot && (
                      <View style={styles.warningBox}>
                        <Text style={styles.warningText}>
                          Driver appears not to be moving. You can cancel and re-advertise this spot.
                        </Text>
                        <Pressable
                          style={styles.dangerButton}
                          onPress={() => cancelAndPrepareRelist(handoff, spot)}
                        >
                          <Text style={styles.primaryButtonText}>Cancel & re-advertise</Text>
                        </Pressable>
                      </View>
                    )}

                    {handoff.status === "claimed" && handoff.owner_id === userId && (
                      <Text style={styles.helpText}>
                        Waiting for the driver to arrive.
                      </Text>
                    )}

                    {handoff.status === "arrived" && handoff.owner_id === userId && (
                      <Pressable
                        style={styles.primaryButtonSmall}
                        onPress={() => completeHandoff(handoff)}
                      >
                        <Text style={styles.primaryButtonText}>Complete handoff</Text>
                      </Pressable>
                    )}

                    {handoff.status === "arrived" && handoff.driver_id === userId && (
                      <Text style={styles.helpText}>
                        Waiting for owner confirmation.
                      </Text>
                    )}

                    {(handoff.status === "claimed" || handoff.status === "arrived") && (
                      <Pressable
                        style={styles.dangerButton}
                        onPress={() => cancelHandoff(handoff)}
                      >
                        <Text style={styles.primaryButtonText}>
                          {handoff.driver_id === userId ? "Cancel claim" : "Cancel handoff"}
                        </Text>
                      </Pressable>
                    )}

                    {handoff.status === "cancelled" && handoff.owner_id === userId && spot && (
                      <Pressable
                        style={styles.primaryButtonCompact}
                        onPress={() => prepareRelistCancelledSpot(handoff, spot)}
                      >
                        <Text style={styles.primaryButtonText}>Relist spot</Text>
                      </Pressable>
                    )}

                    {renderRatingButtons(handoff)}
                  </View>
                );
              })
            )}
          </>
        )}

        {screen === "wallet" && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Beta status</Text>
            <Text style={styles.cardTitle}>Free community testing</Text>
            <Text style={styles.cardText}>
              Spottero is currently free while we test reliability, safety, and usability with early users.
            </Text>
            <Text style={styles.cardText}>
              Payments, subscriptions, and rewards are disabled during this beta phase.
            </Text>
          </View>
        )}

        {screen === "cars" && (
          <>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>{editingCarId ? "Edit car" : "Add car"}</Text>
              <Text style={styles.helpText}>
                Search and select your make, model, year, and color. Size is automatically suggested from the selected model, but you can still adjust it if needed.
              </Text>

              <View style={styles.avatarPreviewRow}>
                <CarAvatar color={carColor} size={carSize} />
                <View style={styles.avatarPreviewText}>
                  <Text style={styles.cardTitle}>
                    {carColor} {carYear || "Year"} {carMake || "Make"} {carModel || "Model"}
                  </Text>
                  <Text style={styles.cardText}>Suggested size: {carSize}</Text>
                </View>
              </View>

              <Text style={styles.label}>Make</Text>
              <Pressable
                style={styles.selectorSummary}
                onPress={() => setCarPickerOpen(carPickerOpen === "make" ? null : "make")}
              >
                <Text style={styles.selectorSummaryText}>
                  {carMake || "Choose make"}
                </Text>
                <Text style={styles.selectorSummaryAction}>
                  {carPickerOpen === "make" ? "Hide" : "Search"}
                </Text>
              </Pressable>

              {carPickerOpen === "make" && (
                <View style={styles.dropdownPanel}>
                  <TextInput
                    value={makeSearch}
                    onChangeText={(text) => {
                      setMakeSearch(text);
                      setSelectedMakeId(null);
                      setSelectedModelId(null);
                      setCarMake("");
                      setCarModel("");
                      setVehicleModels([]);
                    }}
                    placeholder="Search make, e.g. TOYOTA"
                    placeholderTextColor="#8b93a7"
                    autoCapitalize="characters"
                    style={styles.input}
                  />

                  {loadingVehicleMakes && (
                    <View style={styles.loadingRow}>
                      <ActivityIndicator />
                      <Text style={styles.loadingText}>Loading makes...</Text>
                    </View>
                  )}

                  {filteredVehicleMakes.length > 0 ? (
                    <View style={styles.searchResultsPanelCompact}>
                      {filteredVehicleMakes.map((make) => (
                        <Pressable
                          key={make.id}
                          onPress={() => selectVehicleMake(make)}
                          style={[
                            styles.searchResultButton,
                            selectedMakeId === make.id && styles.searchResultButtonActive,
                          ]}
                        >
                          <Text style={styles.searchResultText}>{make.name}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : (
                    <Text style={styles.empty}>No makes found. Try another search.</Text>
                  )}
                </View>
              )}

              <Text style={styles.label}>Model</Text>
              <Pressable
                style={[
                  styles.selectorSummary,
                  !selectedMakeId && styles.selectorSummaryDisabled,
                ]}
                onPress={() => {
                  if (!selectedMakeId) {
                    Alert.alert("Choose make first", "Please select a car make before choosing a model.");
                    return;
                  }
                  setCarPickerOpen(carPickerOpen === "model" ? null : "model");
                }}
              >
                <Text style={styles.selectorSummaryText}>
                  {carModel || (selectedMakeId ? "Choose model" : "Choose make first")}
                </Text>
                <Text style={styles.selectorSummaryAction}>
                  {carPickerOpen === "model" ? "Hide" : "Search"}
                </Text>
              </Pressable>

              {carPickerOpen === "model" && selectedMakeId && (
                <View style={styles.dropdownPanel}>
                  <TextInput
                    value={modelSearch}
                    onChangeText={(text) => {
                      setModelSearch(text);
                      setSelectedModelId(null);
                      setCarModel("");
                    }}
                    placeholder="Search model"
                    placeholderTextColor="#8b93a7"
                    autoCapitalize="characters"
                    style={styles.input}
                  />

                  {loadingVehicleModels && (
                    <View style={styles.loadingRow}>
                      <ActivityIndicator />
                      <Text style={styles.loadingText}>Loading models...</Text>
                    </View>
                  )}

                  {filteredVehicleModels.length > 0 ? (
                    <View style={styles.searchResultsPanelCompact}>
                      {filteredVehicleModels.map((model) => (
                        <Pressable
                          key={model.id}
                          onPress={() => selectVehicleModel(model)}
                          style={[
                            styles.searchResultButton,
                            selectedModelId === model.id && styles.searchResultButtonActive,
                          ]}
                        >
                          <Text style={styles.searchResultText}>
                            {model.name}
                            {model.size ? ` · ${model.size}` : ""}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : (
                    <Text style={styles.empty}>No models found for this search.</Text>
                  )}
                </View>
              )}

              <Text style={styles.label}>Year</Text>
              <Pressable
                style={styles.selectorSummary}
                onPress={() => setCarPickerOpen(carPickerOpen === "year" ? null : "year")}
              >
                <Text style={styles.selectorSummaryText}>
                  {carYear || "Choose year"}
                </Text>
                <Text style={styles.selectorSummaryAction}>
                  {carPickerOpen === "year" ? "Hide" : "Search"}
                </Text>
              </Pressable>

              {carPickerOpen === "year" && (
                <View style={styles.dropdownPanel}>
                  <TextInput
                    value={yearSearch}
                    onChangeText={(text) => {
                      setYearSearch(text);
                      if (CAR_YEARS.includes(text)) setCarYear(text);
                    }}
                    placeholder="Search year, e.g. 2022"
                    placeholderTextColor="#8b93a7"
                    keyboardType="number-pad"
                    style={styles.input}
                  />

                  <View style={styles.searchResultsPanelCompact}>
                    {filteredCarYears.map((year) => (
                      <Pressable
                        key={year}
                        onPress={() => {
                          setCarYear(year);
                          setYearSearch(year);
                          setCarPickerOpen("color");
                        }}
                        style={[
                          styles.searchResultButton,
                          carYear === year && styles.searchResultButtonActive,
                        ]}
                      >
                        <Text style={styles.searchResultText}>{year}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}

              <Text style={styles.label}>Car color</Text>
              <Pressable
                style={styles.selectorSummary}
                onPress={() => setCarPickerOpen(carPickerOpen === "color" ? null : "color")}
              >
                <View style={styles.selectorColorRow}>
                  <View
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: getColorHex(carColor) },
                      carColor === "White" && styles.colorSwatchLight,
                    ]}
                  />
                  <Text style={styles.selectorSummaryText}>{carColor}</Text>
                </View>
                <Text style={styles.selectorSummaryAction}>
                  {carPickerOpen === "color" ? "Hide" : "Change"}
                </Text>
              </Pressable>

              {carPickerOpen === "color" && (
                <View style={styles.dropdownPanel}>
                  <TextInput
                    value={colorSearch}
                    onChangeText={setColorSearch}
                    placeholder="Search color, e.g. Blue"
                    placeholderTextColor="#8b93a7"
                    autoCapitalize="words"
                    style={styles.input}
                  />

                  <View style={styles.colorGrid}>
                    {filteredCarColors.map((color) => (
                      <Pressable
                        key={color}
                        onPress={() => {
                          setCarColor(color);
                          setColorSearch(color);
                          setCarPickerOpen(null);
                        }}
                        style={[
                          styles.colorOption,
                          carColor === color && styles.colorOptionActive,
                        ]}
                      >
                        <View
                          style={[
                            styles.colorSwatch,
                            { backgroundColor: getColorHex(color) },
                            color === "White" && styles.colorSwatchLight,
                          ]}
                        />
                        <Text style={[styles.chipText, carColor === color && styles.chipTextActive]}>{color}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}

              <View style={styles.compactSizeBox}>
                <Text style={styles.label}>Car size</Text>
                <Text style={styles.helpText}>
                  Auto-selected from the model when available. Adjust only if it looks wrong.
                </Text>
                <View style={styles.row}>
                  {(["small", "medium", "large"] as CarSize[]).map((size) => (
                    <Pressable
                      key={size}
                      onPress={() => setCarSize(size)}
                      style={[styles.chip, carSize === size && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, carSize === size && styles.chipTextActive]}>{size}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <TextInput
                value={carLicensePlate}
                onChangeText={setCarLicensePlate}
                placeholder="License plate"
                placeholderTextColor="#8b93a7"
                autoCapitalize="characters"
                style={styles.input}
              />

              <Pressable style={styles.primaryButton} onPress={addCar}>
                <Text style={styles.primaryButtonText}>
                  {editingCarId ? "Update Car" : "Save Car"}
                </Text>
              </Pressable>

              {editingCarId && (
                <Pressable style={styles.secondaryButton} onPress={resetCarForm}>
                  <Text style={styles.secondaryButtonText}>Cancel Editing</Text>
                </Pressable>
              )}
            </View>

            {cars.map((car) => (
              <View
                key={car.id}
                style={[styles.card, activeCarId === car.id && styles.bestCard]}
              >
                <Pressable onPress={() => selectCar(car.id)}>
                  <View style={styles.carCardHeader}>
                    <CarAvatar color={car.color} size={car.size} />
                    <View style={styles.carCardText}>
                      <Text style={styles.cardTitle}>
                        {car.color ?? ""} {car.year} {car.make} {car.model}
                      </Text>
                      <Text style={styles.cardText}>Size: {car.size}</Text>
                      <Text style={styles.cardText}>License: {maskLicensePlate(car.license_plate)}</Text>
                      <Text style={styles.cardText}>
                        {activeCarId === car.id ? "Selected" : "Tap to select"}
                      </Text>
                    </View>
                  </View>
                </Pressable>

                <View style={styles.actionRow}>
                  <Pressable style={styles.primaryButtonHalf} onPress={() => startEditCar(car)}>
                    <Text style={styles.primaryButtonText}>Edit</Text>
                  </Pressable>

                  <Pressable style={styles.dangerButtonHalf} onPress={() => deleteCar(car)}>
                    <Text style={styles.primaryButtonText}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </>
        )}

        {screen === "account" && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Account</Text>
            <Text style={styles.cardText}>Signed in as: {session.user.email}</Text>

            <View style={styles.statsBox}>
              <Text style={styles.cardTitle}>Trust score</Text>
              {renderTrustStats(userId, "You")}
            </View>

            <Text style={styles.label}>Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              placeholderTextColor="#8b93a7"
              style={styles.input}
            />

            <View style={styles.betaNotice}>
              <Text style={styles.betaNoticeTitle}>Free beta access</Text>
              <Text style={styles.betaNoticeText}>
                Spottero is currently free while we test, improve reliability, and fix usability issues with early users.
              </Text>
              <Text style={styles.betaNoticeText}>
                A paid plan may be introduced in the future. You will be notified before anything changes.
              </Text>
            </View>

            <View style={styles.feedbackBox}>
              <Text style={styles.cardTitle}>Send feedback</Text>
              <Text style={styles.cardText}>
                Help us improve Spottero before public launch. Bugs, confusing screens, missing features, and safety concerns are all useful.
              </Text>
              <TextInput
                value={feedbackMessage}
                onChangeText={setFeedbackMessage}
                placeholder="Write your feedback..."
                placeholderTextColor="#8b93a7"
                style={[styles.input, styles.feedbackInput]}
                multiline
              />
              <View style={styles.compactActionRow}>
                <Pressable style={styles.primaryButtonCompact} onPress={submitFeedback} disabled={sendingFeedback}>
                  <Text style={styles.primaryButtonText}>{sendingFeedback ? "Sending..." : "Submit"}</Text>
                </Pressable>
                <Pressable style={styles.secondaryButtonCompact} onPress={openFeedbackEmail}>
                  <Text style={styles.secondaryButtonText}>Email us</Text>
                </Pressable>
              </View>
              <Text style={styles.helpText}>spottero.app@gmail.com</Text>
            </View>

            <View style={styles.legalNoticeBox}>
              <Text style={styles.cardTitle}>Beta legal notice</Text>
              <Text style={styles.cardText}>
                By using Spottero, you agree to use it responsibly, obey local parking rules, and understand that user-listed spaces are not guaranteed.
              </Text>
              <View style={styles.compactActionRow}>
                <Pressable style={styles.secondaryButtonCompact} onPress={showBetaTerms}>
                  <Text style={styles.secondaryButtonText}>Terms</Text>
                </Pressable>
                <Pressable style={styles.secondaryButtonCompact} onPress={showBetaPrivacy}>
                  <Text style={styles.secondaryButtonText}>Privacy</Text>
                </Pressable>
              </View>
            </View>

            <Pressable style={styles.primaryButton} onPress={updateProfile}>
              <Text style={styles.primaryButtonText}>Save Profile</Text>
            </Pressable>

            <Pressable style={styles.secondaryButton} onPress={refreshData}>
              <Text style={styles.secondaryButtonText}>Refresh Data</Text>
            </Pressable>

            <Pressable style={styles.dangerButton} onPress={logout}>
              <Text style={styles.primaryButtonText}>Logout</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      <BottomNav current={screen} onNavigate={navigate} />
    </SafeAreaView>
  );
}


function MenuItem({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.menuItem}>
      <Text style={styles.menuItemText}>{label}</Text>
    </Pressable>
  );
}

const COLORS = {
  bg: "#F4F1EA",
  surface: "#FFFFFF",
  surfaceAlt: "#F8F7F4",
  text: "#111111",
  muted: "#6F6F6F",
  faint: "#A7A29A",
  border: "#E8E2D7",
  black: "#101010",
  success: "#0A8F4A",
  warning: "#B7791F",
  danger: "#C62828",
  accent: "#1D4ED8",
};

const SHADOW = {
  shadowColor: "#000",
  shadowOpacity: 0.08,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 10 },
  elevation: 6,
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  screenScroller: { flex: 1, backgroundColor: COLORS.bg },
  page: { paddingHorizontal: 14, paddingBottom: 104 },
  center: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: "center",
    alignItems: "center",
  },

  fixedHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: COLORS.bg,
    zIndex: 20,
  },
  title: { color: COLORS.text, fontSize: 30, fontWeight: "900", letterSpacing: -1 },
  headerSubtitle: { color: COLORS.muted, fontSize: 13, fontWeight: "700", marginTop: 2 },
  headerPill: {
    backgroundColor: COLORS.surface,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOW,
    shadowOpacity: 0.04,
  },
  headerPillText: { color: COLORS.text, fontSize: 13, fontWeight: "900" },
  burger: { color: COLORS.text, fontSize: 28, fontWeight: "900" },


  agreementBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    marginBottom: 10,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surface,
  },
  checkboxChecked: {
    backgroundColor: COLORS.black,
    borderColor: COLORS.black,
  },
  checkboxMark: {
    color: COLORS.surface,
    fontWeight: "900",
    fontSize: 14,
  },
  agreementText: {
    flex: 1,
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
  },
  legalLinksRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 12,
  },
  legalLink: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 13,
    textDecorationLine: "underline",
  },
  legalSeparator: {
    color: COLORS.faint,
    fontWeight: "900",
  },
  feedbackBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  legalNoticeBox: {
    backgroundColor: "#F6F8FF",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: "#DDE6FF",
    marginBottom: 14,
  },
  feedbackInput: {
    minHeight: 96,
    textAlignVertical: "top",
  },
  compactActionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  secondaryButtonCompact: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  authContainer: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: "center",
    padding: 22,
  },
  authTitle: {
    color: COLORS.text,
    fontSize: 46,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 32,
    letterSpacing: -1.5,
  },
  googleButton: {
    backgroundColor: COLORS.surface,
    padding: 16,
    borderRadius: 18,
    alignItems: "center",
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOW,
  },
  googleButtonText: { color: COLORS.text, fontSize: 16, fontWeight: "900" },
  appleButton: {
    backgroundColor: COLORS.black,
    padding: 16,
    borderRadius: 18,
    alignItems: "center",
    marginBottom: 12,
    ...SHADOW,
  },
  appleButtonText: { color: "white", fontSize: 16, fontWeight: "900" },
  dividerText: {
    color: COLORS.muted,
    textAlign: "center",
    marginBottom: 14,
    fontWeight: "800",
  },

  marketStage: { marginHorizontal: -16, marginTop: -4 },
  mapWrapper: {
    height: 540,
    marginBottom: 0,
    overflow: "hidden",
    position: "relative",
    backgroundColor: "#DDD7CC",
  },
  map: { flex: 1 },
  floatingSearchCard: {
    position: "absolute",
    top: 18,
    left: 16,
    right: 16,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderRadius: 28,
    padding: 16,
    zIndex: 25,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 14 },
    elevation: 14,
  },
  searchEyebrow: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  marketSheet: {
    marginTop: -54,
    marginHorizontal: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 34,
    padding: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.8)",
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: -2 },
    elevation: 16,
  },
  sheetHandle: {
    width: 48,
    height: 5,
    borderRadius: 999,
    backgroundColor: "#D9D2C7",
    alignSelf: "center",
    marginBottom: 18,
  },
  sheetHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 14,
    alignItems: "flex-start",
    marginBottom: 14,
  },
  sheetTitle: { color: COLORS.text, fontSize: 25, fontWeight: "900", letterSpacing: -0.8 },
  sheetSubtitle: { color: COLORS.muted, fontSize: 13, fontWeight: "700", lineHeight: 18, marginTop: 4, maxWidth: 250 },
  sheetBadge: {
    minWidth: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.black,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  sheetBadgeText: { color: "white", fontSize: 12, fontWeight: "900", textTransform: "uppercase" },
  statusGrid: { flexDirection: "row", gap: 8, marginBottom: 14 },
  statusChip: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statusValue: { color: COLORS.text, fontSize: 14, fontWeight: "900" },
  statusLabel: { color: COLORS.muted, fontSize: 11, fontWeight: "800", marginTop: 3 },
  successBanner: {
    backgroundColor: "#E8F7EE",
    borderRadius: 18,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#C8EBD5",
  },
  successBannerText: { color: COLORS.success, fontWeight: "900" },

  markerDot: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: "white",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  markerText: { color: "white", fontSize: 15, fontWeight: "900" },
  destinationMarker: { backgroundColor: COLORS.accent },
  availableMarker: { backgroundColor: COLORS.black },
  claimedMarker: { backgroundColor: COLORS.warning },
  priceMarker: {
    minWidth: 54,
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "white",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  priceMarkerText: { color: "white", fontSize: 14, fontWeight: "900" },

  locateButton: {
    position: "absolute",
    right: 18,
    bottom: 74,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    ...SHADOW,
    zIndex: 15,
  },
  locateButtonText: { color: COLORS.text, fontSize: 24, fontWeight: "900" },

  proSpotCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 28,
    padding: 18,
    marginTop: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOW,
  },
  proSpotCardBest: { borderColor: COLORS.black, borderWidth: 1.5, shadowOpacity: 0.12 },
  proSpotHeader: { flexDirection: "row", justifyContent: "space-between", gap: 14, alignItems: "flex-start" },
  proSpotTextBlock: { flex: 1, paddingRight: 8 },
  recommendedTag: {
    color: COLORS.success,
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  proSpotEta: { color: COLORS.text, fontSize: 24, fontWeight: "900", letterSpacing: -0.8 },
  proSpotAddress: { color: COLORS.muted, fontSize: 14, fontWeight: "700", marginTop: 4 },
  pricePill: { backgroundColor: COLORS.black, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  pricePillText: { color: "white", fontSize: 17, fontWeight: "900" },
  proSpotMetricsRow: { flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 14 },
  metricPill: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  metricPillText: { color: COLORS.muted, fontSize: 12, fontWeight: "900" },
  emptyStateCard: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 12,
  },
  emptyStateTitle: { color: COLORS.text, fontSize: 18, fontWeight: "900", marginBottom: 6 },

  bottomNav: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 14,
    height: 72,
    borderRadius: 28,
    backgroundColor: "rgba(255,255,255,0.96)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 18,
  },
  bottomNavItem: {
    flex: 1,
    height: 56,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  bottomNavItemActive: { backgroundColor: COLORS.black },
  bottomNavIcon: { color: COLORS.muted, fontSize: 17, fontWeight: "900" },
  bottomNavIconActive: { color: "white" },
  bottomNavLabel: { color: COLORS.muted, fontSize: 10, fontWeight: "900", marginTop: 2 },
  bottomNavLabelActive: { color: "white" },

  card: {
    backgroundColor: COLORS.surface,
    padding: 16,
    marginBottom: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOW,
  },
  bestCard: { borderColor: COLORS.black, borderWidth: 1.5 },
  cardTitle: { color: COLORS.text, fontSize: 18, fontWeight: "900", marginBottom: 6, letterSpacing: -0.3 },
  cardText: { color: COLORS.muted, fontSize: 14, fontWeight: "700", marginBottom: 5, lineHeight: 19 },
  sectionTitle: { color: COLORS.text, fontSize: 24, fontWeight: "900", marginBottom: 12, letterSpacing: -0.8 },
  label: { color: COLORS.text, fontSize: 14, fontWeight: "900", marginBottom: 8 },
  meta: { color: COLORS.muted, fontSize: 14, fontWeight: "700", marginBottom: 10 },
  liveMeta: { color: COLORS.success, fontSize: 13, fontWeight: "900", marginBottom: 12 },
  helpText: { color: COLORS.muted, fontSize: 13, fontWeight: "700", lineHeight: 19, marginBottom: 12 },
  betaNotice: {
    backgroundColor: "#FFF8E7",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#F3D89B",
    marginBottom: 12,
  },
  betaNoticeTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "900",
    marginBottom: 6,
  },
  betaNoticeText: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
    marginBottom: 4,
  },

  inlinePanel: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 10,
    marginBottom: 10,
  },

  warningText: { color: COLORS.warning, fontSize: 14, fontWeight: "900", marginBottom: 12 },
  warningBox: {
    backgroundColor: "#FFF8E8",
    borderColor: "#F4D48E",
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  timerText: { color: COLORS.success, fontSize: 16, fontWeight: "900", marginBottom: 6 },
  badge: {
    alignSelf: "flex-start",
    color: COLORS.success,
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  success: { color: COLORS.success, fontSize: 15, fontWeight: "900", marginBottom: 14 },
  empty: { color: COLORS.muted, fontSize: 14, fontWeight: "700", lineHeight: 20 },

  input: {
    backgroundColor: COLORS.surfaceAlt,
    color: COLORS.text,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 15,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    fontSize: 15,
    fontWeight: "700",
  },
  inputNoMargin: {
    backgroundColor: COLORS.surfaceAlt,
    color: COLORS.text,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    fontSize: 15,
    fontWeight: "700",
  },
  searchBox: { marginBottom: 12 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, marginBottom: 8 },
  loadingText: { color: COLORS.muted, fontWeight: "800" },
  resultsBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    marginTop: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
    maxHeight: 220,
  },
  resultItem: { padding: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  resultText: { color: COLORS.text, fontSize: 14, fontWeight: "800" },
  locationShortcutButton: {
    alignSelf: "flex-start",
    backgroundColor: "#E8F7EE",
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 9,
    marginTop: 8,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: "#C8EBD5",
  },
  locationShortcutText: {
    color: COLORS.success,
    fontSize: 13,
    fontWeight: "900",
  },

  primaryButton: {
    backgroundColor: COLORS.black,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 15,
    alignItems: "center",
    marginBottom: 10,
  },
  primaryButtonCompact: {
    backgroundColor: COLORS.black,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 8,
  },
  primaryButtonSmall: {
    backgroundColor: COLORS.black,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 10,
  },
  primaryButtonHalf: {
    flex: 1,
    backgroundColor: COLORS.black,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 14,
    alignItems: "center",
  },
  primaryButtonText: { color: "white", fontSize: 14, fontWeight: "900" },
  secondaryButton: {
    backgroundColor: COLORS.surfaceAlt,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 15,
    alignItems: "center",
    marginTop: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  secondaryButtonText: { color: COLORS.text, fontSize: 14, fontWeight: "900" },
  dangerButton: {
    backgroundColor: COLORS.danger,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 15,
    alignItems: "center",
    marginTop: 10,
    marginBottom: 10,
  },
  dangerButtonHalf: {
    flex: 1,
    backgroundColor: COLORS.danger,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 14,
    alignItems: "center",
  },

  row: { flexDirection: "row", gap: 8, flexWrap: "wrap", marginBottom: 10 },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  chip: {
    backgroundColor: COLORS.surfaceAlt,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.black, borderColor: COLORS.black },
  chipText: { color: COLORS.text, fontWeight: "900", fontSize: 14 },
  chipTextActive: { color: COLORS.surface },

  menu: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
    overflow: "hidden",
    ...SHADOW,
  },
  menuItem: { padding: 16, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  menuItemText: { color: COLORS.text, fontSize: 16, fontWeight: "900" },

  historyItem: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 14, marginTop: 14 },
  wallet: { color: COLORS.text, fontSize: 52, fontWeight: "900", marginBottom: 14, letterSpacing: -1.5 },

  statsBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  ratingBox: { backgroundColor: COLORS.surfaceAlt, borderRadius: 20, padding: 14, marginTop: 12, borderWidth: 1, borderColor: COLORS.border },
  ratingRow: { flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 10 },
  ratingButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingButtonText: { color: COLORS.text, fontSize: 18, fontWeight: "900" },

  activeClaimHeader: {
    backgroundColor: COLORS.black,
    borderRadius: 24,
    padding: 18,
    marginBottom: 16,
  },
  activeClaimHeaderText: { flex: 1 },
  codeBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginVertical: 12,
  },
  codeLabel: { color: COLORS.muted, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.8 },
  codeValue: { color: COLORS.text, fontSize: 32, fontWeight: "900", letterSpacing: 3, marginTop: 4 },

  carCardHeader: { flexDirection: "row", alignItems: "center", gap: 14 },
  carCardText: { flex: 1 },
  carAvatar: { width: 76, height: 44, position: "relative", justifyContent: "flex-end" },
  carAvatarBody: {
    height: 26,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.8)",
  },
  carAvatarTop: {
    position: "absolute",
    top: 2,
    left: 19,
    right: 19,
    height: 22,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.8)",
  },
  carAvatarWindow: {
    position: "absolute",
    top: 8,
    left: 30,
    right: 30,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.55)",
  },
  carAvatarWheelLeft: { position: "absolute", bottom: 0, left: 14, width: 12, height: 12, borderRadius: 6, backgroundColor: "#111" },
  carAvatarWheelRight: { position: "absolute", bottom: 0, right: 14, width: 12, height: 12, borderRadius: 6, backgroundColor: "#111" },
  avatarPreviewRow: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 14 },
  avatarPreviewText: { flex: 1 },

  colorGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 14 },
  colorOption: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surface,
  },
  colorOptionActive: { borderColor: COLORS.black, borderWidth: 3 },
  colorSwatch: { width: 32, height: 32, borderRadius: 16 },
  colorSwatchLight: { borderWidth: 1, borderColor: COLORS.border },
  selectorColorRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  selectorSummary: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 12,
  },
  selectorSummaryDisabled: { opacity: 0.5 },
  selectorSummaryText: { color: COLORS.text, fontSize: 15, fontWeight: "900" },
  selectorSummaryAction: { color: COLORS.muted, fontSize: 12, fontWeight: "800", marginTop: 4 },
  dropdownPanel: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
    padding: 10,
    ...SHADOW,
  },
  searchResultsPanelCompact: { maxHeight: 260 },
  searchResultButton: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    marginBottom: 6,
    backgroundColor: COLORS.surfaceAlt,
  },
  searchResultButtonActive: { backgroundColor: COLORS.black },
  searchResultText: { color: COLORS.text, fontWeight: "800" },
  compactSizeBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
});
