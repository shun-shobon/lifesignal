import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 40,
    backgroundColor: "#f8f9fb",
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    marginBottom: 12,
    color: "#1b1c20",
  },
  warning: {
    color: "#a2342a",
    marginBottom: 12,
  },
  statusMessage: {
    backgroundColor: "#e6eefc",
    borderRadius: 8,
    padding: 10,
    color: "#173d6d",
    marginBottom: 12,
  },
  section: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    shadowColor: "#000000",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 10,
    color: "#1b1c20",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  label: {
    color: "#4b5563",
    fontSize: 13,
  },
  value: {
    color: "#111827",
    fontSize: 13,
    textAlign: "right",
  },
  helperText: {
    color: "#6b7280",
    fontSize: 12,
    marginBottom: 8,
  },
  textInput: {
    borderColor: "#d1d5db",
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111827",
    backgroundColor: "#f9fafb",
    marginBottom: 10,
  },
  button: {
    backgroundColor: "#2f6fed",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 8,
  },
  buttonSecondary: {
    backgroundColor: "#e6e8ef",
  },
  buttonPressed: {
    opacity: 0.9,
  },
  buttonDisabled: {
    backgroundColor: "#cbd5e1",
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "600",
  },
  buttonTextSecondary: {
    color: "#1b1c20",
  },
  buttonTextDisabled: {
    color: "#64748b",
  },
});
