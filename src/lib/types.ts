export type Sex = "boy" | "girl" | "none";
export type FeedingType = "breast" | "bottle" | "both" | "solids";
export type Units = "metric" | "imperial";
export type AccentName = "blush" | "butter" | "mint" | "lavender" | "peach" | "sky";
export const ACCENTS: AccentName[] = ["blush", "butter", "mint", "lavender", "peach", "sky"];
export type Role = "mom" | "dad" | "parent" | "guardian" | "other";

export interface UserDoc {
  displayName: string;
  email?: string;
  photoURL?: string;
  role?: Role;
  coParentName?: string;
  units: Units;
  locale: "en" | "nl";
  onboardingComplete: boolean;
  activeBabyId?: string;
  quiet?: { enabled: boolean; start: string; end: string };
  feedReminderAsked?: boolean; // the post-first-feed prompt was answered
  wrappedSeen?: Record<string, number>; // `${babyId}_${n}` -> seen at
  tz?: string;
  createdAt?: number;
}

export interface Baby {
  id: string;
  name: string;
  sex: Sex;
  birthDate: string; // yyyy-MM-dd
  gestationWeeks?: number;
  birthWeightG?: number;
  birthLengthCm?: number;
  birthHeadCm?: number;
  feedingType: FeedingType;
  color: AccentName;
  photoKey?: string;
  ownerUid: string;
  memberUids: string[];
  members?: Record<string, { name: string; role?: Role; photoURL?: string }>;
  vitamin?: { enabled: boolean; name: string }; // daily vitamin tracker, shared by both parents
  lastSupplementAt?: number;
  vaccines?: Record<string, number>; // vaccination moment id -> day it was given
  familyToken?: string; // public read-only family page
  lastFeedAt?: number;
  // Wrapped bookkeeping (server decides readiness)
  nextWrappedAt?: number;
  wrappedCheckedN?: number;
  wrappedReadyN?: number;
  wrappedAvailable?: number[];
  wrappedPushedN?: number;
  yearWrappedPushed?: number; // the calendar year whose New Year Wrapped was announced
}

export type EventType = "feed" | "sleep" | "diaper" | "growth" | "moment" | "temperature" | "supplement";

export interface EventData {
  method?: "breast" | "bottle" | "pump" | "solid";
  side?: "left" | "right" | "both";
  ml?: number;
  milk?: "breast" | "formula";
  food?: string;
  kind?: string; // sleep: nap|night, diaper: wet|dirty|mixed
  color?: string;
  weightG?: number;
  lengthCm?: number;
  headCm?: number;
  milestone?: string; // key from lib/milestones
  title?: string; // custom title for a moment
  shared?: boolean; // moment visible on the family page
  tempC?: number; // temperature, always stored in °C
  tempMethod?: "forehead" | "ear" | "armpit" | "rectal";
}

export interface EventDoc {
  id: string;
  type: EventType;
  start: number;
  end?: number | null;
  data: EventData;
  note?: string;
  photoKey?: string;
  photoPending?: boolean; // photo chosen offline, uploads when back online
  pending?: boolean; // client only: not yet synced to the server
  createdBy: string;
  updatedAt: number;
}

export interface Reminder {
  id: string;
  ownerUid: string;
  babyId: string;
  type: "feed" | "daily" | "vaccine" | "weekly";
  enabled: boolean;
  intervalHours?: number; // feed
  time?: string; // daily and weekly HH:mm
  label?: string; // daily
  weekday?: number; // weekly, 0 = Sunday
  notifyAt?: number; // vaccine: when to send, kept up to date by the app
  title?: string; // vaccine: the message
  body?: string;
  lastSentAt?: number;
  lastSentDay?: string;
}
