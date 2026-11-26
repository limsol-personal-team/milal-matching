export const AttendanceFormSchema = [
  {
    key: "date",
    isRequired: false,
    props: {
      name: "date",
      label: "Date",
      type: "date" 
    }
  }
]

export const VolunteerHoursFormSchema = [
  {
    key: "service_type",
    isRequired: true,
    props: {
      name: "service_type",
      label: "Service Type",
      type: "select",
      options: [
        { value: "saturday_agape", label: "Saturday Agape" },
        { value: "orientation", label: "Orientation" },
        { value: "backfill", label: "Backfill" },
        { value: "other", label: "Special event" }
      ]
    }
  },
  {
    key: "service_date",
    isRequired: true,
    props: {
      name: "service_date",
      label: "Service Date",
      type: "datetime-local"
    }
  },
  {
    key: "hours",
    isRequired: true,
    props: {
      name: "hours",
      label: "Hours",
      type: "number"
    }
  },
  {
    key: "description",
    isRequired: false,
    props: {
      name: "description",
      label: "Description",
      type: "text"
    }
  }
]
