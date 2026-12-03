import telemetryService from "../../services/telemetryService";

export const getTelemetryDashboard = (range) => telemetryService.getPlaybackDashboard(range);
