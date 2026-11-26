import { useAuth0 } from "@auth0/auth0-react";
import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
import { UserTypes } from "./constants";

export const postSignInRecord = async (data: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/auth/sign_in_record",
    method: "POST",
    data: data
  }
  return callExternalApi(config);
};

export const getSignInToken = async (authToken: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/auth/sign_in_token",
    method: "GET"
  }
  return callExternalApi(config, authToken);
};

export const postSignInToken = async (authToken: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/auth/sign_in_token",
    method: "POST"
  }
  return callExternalApi(config, authToken);
};

export const checkSignInToken = async (token: any) => {
  const config: AxiosRequestConfig = {
    url: `/api/auth/sign_in_check?token=${token}`,
    method: "GET"
  }
  return callExternalApi(config);
};

export const postUserData = async (authToken: any, data: any, userType: UserTypes) => {
  const config: AxiosRequestConfig = {
    url: `/api/${userType}`,
    method: "POST",
    data: data
  }
  return callExternalApi(config, authToken);
}

export const putUserData = async (authToken: any, userId: string, data: any, userType: UserTypes) => {
  const config: AxiosRequestConfig = {
    url: `/api/${userType}/${userId}`,
    method: "PUT",
    data: data
  }
  return callExternalApi(config, authToken);
}

export const deleteUserData = async (authToken: any, userId: string, userType: UserTypes) => {
  const config: AxiosRequestConfig = {
    url: `/api/${userType}/${userId}`,
    method: "DELETE"
  }
  return callExternalApi(config, authToken);
}

export const getUserData = async (authToken: any, userType: UserTypes, queryString?: string) => {
  let url = `/api/${userType}`;
  if (queryString) {
    url += `?${queryString}`;
  }
  const config: AxiosRequestConfig = {
    url: url,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const postMatchData = async (authToken: any, data: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/records/match",
    method: "POST",
    data: data
  }
  return callExternalApi(config, authToken);
}

export const postUnmatchData = async (authToken: any, data: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/records/unmatch",
    method: "POST",
    data: data
  }
  return callExternalApi(config, authToken);
}

// Friends present per day, names only: [{match_date, milal_friend: {id, first_name, last_name}, volunteer | null}]
export const getAttendance = async (authToken: any, start: string, end: string) => {
  const config: AxiosRequestConfig = {
    url: `/api/records/attendance?start=${start}&end=${end}`,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const getMatchData = async (authToken: any, queryString: any) => {
  let url = "/api/records";
  if (queryString) {
    url += `?${queryString}`
  }
  const config: AxiosRequestConfig = {
    url: url,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const getMatchDataWithRecommendations = async (authToken: any, queryString: any) => {
  let url = "/api/records/with_recommendations";
  if (queryString) {
    url += `?${queryString}`
  }
  const config: AxiosRequestConfig = {
    url: url,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const getTodayBoard = async (authToken: any, activeOnly: boolean = true) => {
  const config: AxiosRequestConfig = {
    url: `/api/records/today_board?active_only=${activeOnly}`,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const getVolunteerHours = async (authToken: any, volunteerId: any) => {
  let url = "/api/volunteer_hours";
  if (volunteerId) {
    url += `?volunteer=${volunteerId}`
  }
  const config: AxiosRequestConfig = {
    url: url,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

// Hours filtered by query string, e.g. "service_type__in=other,orientation&service_date__gte=2026-06-01T00:00:00" (dates need a time)
export const getVolunteerHoursQuery = async (authToken: any, queryString: string) => {
  const config: AxiosRequestConfig = {
    url: `/api/volunteer_hours?${queryString}`,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const deleteVolunteerHoursBulk = async (authToken: any, ids: string[]) => {
  const config: AxiosRequestConfig = {
    url: "/api/volunteer_hours/bulk_delete",
    method: "POST",
    data: { ids }
  }
  return callExternalApi(config, authToken);
}

export const getCheckinHistory = async (authToken: any, date: string) => {
  const config: AxiosRequestConfig = {
    url: `/api/volunteer_hours/checkin_history?date=${date}`,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const putVolunteerHours = async (authToken: any, hoursId: string, data: any) => {
  const config: AxiosRequestConfig = {
    url: `/api/volunteer_hours/${hoursId}`,
    method: "PUT",
    data: data
  }
  return callExternalApi(config, authToken);
}

export const deleteVolunteerHours = async (authToken: any, hoursId: string) => {
  const config: AxiosRequestConfig = {
    url: `/api/volunteer_hours/${hoursId}`,
    method: "DELETE"
  }
  return callExternalApi(config, authToken);
}

export const getEmailAccounts = async (authToken: any, queryString: any) => {
  let url = "/api/email_accounts";
  if (queryString) {
    url += `?${queryString}`
  }
  const config: AxiosRequestConfig = {
    url: url,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const patchEmailAccounts = async (authToken: any, emailId: any, data: any) => {
  const config: AxiosRequestConfig = {
    url: `/api/email_accounts/${emailId}`,
    method: "PATCH",
    data: data
  }
  return callExternalApi(config, authToken);
}

// Server only allows deleting unlinked emails; their unclaimed hours are deleted with them
export const deleteEmailAccount = async (authToken: any, emailId: string) => {
  const config: AxiosRequestConfig = {
    url: `/api/email_accounts/${emailId}`,
    method: "DELETE"
  }
  return callExternalApi(config, authToken);
}

// Record that these linked emails were added (by hand) to the Milal Google Group
export const markEmailsGroupAdded = async (authToken: any, ids: string[]) => {
  const config: AxiosRequestConfig = {
    url: "/api/email_accounts/mark_group_added",
    method: "POST",
    data: { ids }
  }
  return callExternalApi(config, authToken);
}

// Weekly announcement email (Email page)
export const getAnnouncementOverview = async (authToken: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/announcements/overview",
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const putAnnouncementSettings = async (authToken: any, data: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/announcements/settings",
    method: "PUT",
    data
  }
  return callExternalApi(config, authToken);
}

export const syncAnnouncementSchedule = async (authToken: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/announcements/sync_schedule",
    method: "POST"
  }
  return callExternalApi(config, authToken);
}

// Overrides left out (or null) use the template defaults
export const putAnnouncementWeek = async (authToken: any, saturday: string, overrides: any) => {
  const config: AxiosRequestConfig = {
    url: `/api/announcements/weeks/${saturday}`,
    method: "PUT",
    data: overrides
  }
  return callExternalApi(config, authToken);
}

// Renders unsaved overrides: returns { subject, html, text, recipient }
export const postAnnouncementPreview = async (authToken: any, saturday: string, overrides: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/announcements/preview",
    method: "POST",
    data: { saturday, overrides }
  }
  return callExternalApi(config, authToken);
}

export const postAnnouncementTest = async (authToken: any, saturday: string, overrides: any, to?: string) => {
  const config: AxiosRequestConfig = {
    url: "/api/announcements/send_test",
    method: "POST",
    data: { saturday, overrides, to }
  }
  return callExternalApi(config, authToken);
}

// skip = auto-send leaves the week alone (e.g. sent by hand from Gmail); false undoes it
export const postAnnouncementSkip = async (authToken: any, saturday: string, skip: boolean, by?: string) => {
  const config: AxiosRequestConfig = {
    url: "/api/announcements/skip",
    method: "POST",
    data: { saturday, skip, sent_by: by }
  }
  return callExternalApi(config, authToken);
}

// Sends the saved week to the whole group now
export const postAnnouncementSendNow = async (authToken: any, saturday: string, sentBy?: string, resend = false) => {
  const config: AxiosRequestConfig = {
    url: "/api/announcements/send_now",
    method: "POST",
    data: { saturday, sent_by: sentBy, resend }
  }
  return callExternalApi(config, authToken);
}

export const postEmailAccount = async (authToken: any, data: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/email_accounts",
    method: "POST",
    data: data
  }
  return callExternalApi(config, authToken);
}

export const postVolunteerHoursBulkCreate = async ( authToken: any, data: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/volunteer_hours/bulk_create",
    method: "POST",
    data: data
  }
  return callExternalApi(config, authToken);
}

export const postClearSerializerCache = async ( authToken: any) => {
  const config: AxiosRequestConfig = {
    url: "/api/cache/clear_serializer",
    method: "POST"
  }
  return callExternalApi(config, authToken);
}

export const sendVolunteerReport = async (
  authToken: any,
  volunteerIds: string | string[],
  attachHoursLogs: boolean = false,
  startDate?: string,
  endDate?: string
) => {
  // Convert single ID to array for consistency
  const ids = Array.isArray(volunteerIds) ? volunteerIds : [volunteerIds];

  const config: AxiosRequestConfig = {
    url: "/api/volunteer_hours/send_volunteer_report",
    method: "POST",
    data: {
      volunteer_ids: ids,
      attach_hours_logs: attachHoursLogs,
      ...(startDate ? { start_date: startDate } : {}),
      ...(endDate ? { end_date: endDate } : {})
    }
  }
  return callExternalApi(config, authToken);
}

export const updateVolunteerActiveState = async (authToken: any, cutoffDate?: string) => {
  const config: AxiosRequestConfig = {
    url: "/api/volunteers/update_active_state",
    method: "POST",
    data: cutoffDate ? { cutoff_date: cutoffDate } : {}
  }
  return callExternalApi(config, authToken);
}

export const getVolunteerListLightweight = async (authToken: any, queryString?: string) => {
  let url = "/api/volunteers/list_lightweight";
  if (queryString) {
    url += `?${queryString}`;
  }
  const config: AxiosRequestConfig = {
    url: url,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

export const getMilalFriendListLightweight = async (authToken: any, queryString?: string) => {
  let url = "/api/milal_friends/list_lightweight";
  if (queryString) {
    url += `?${queryString}`;
  }
  const config: AxiosRequestConfig = {
    url: url,
    method: "GET"
  }
  return callExternalApi(config, authToken);
}

const callExternalApi = async (config: AxiosRequestConfig, authToken?: any) => {
  try {
    config.headers = config.headers || {};
    config.headers["content-type"] = "application/json";
    if (authToken) {
      config.headers["Authorization"] = `Bearer ${authToken}`;
    }
    const response: AxiosResponse = await axios(config);
    const { data } = response;
    return {
      data,
      error: null
    };
  } catch (error) {
    return {
      data: null,
      error
    };
  }
}