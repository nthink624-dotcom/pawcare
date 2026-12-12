import type { NextRequest } from "next/server";

export function getRelayDiagnostics(request: NextRequest): Promise<Response>;
export function getRelayConfig(request: NextRequest): Promise<Response>;
export function updateRelayConfig(request: NextRequest): Promise<Response>;
export function getRelayTemplates(request: NextRequest): Promise<Response>;
export function sendAlimtalkTest(request: NextRequest): Promise<Response>;
export function getMongshopBookings(): Promise<Response>;
export function getNotificationSchedule(request: NextRequest): Promise<Response>;
export function runNotificationSchedule(request: NextRequest): Promise<Response>;
export function getAndroidCallChoiceOptions(): Promise<Response>;
export function recordAndroidCallChoice(request: NextRequest): Promise<Response>;
