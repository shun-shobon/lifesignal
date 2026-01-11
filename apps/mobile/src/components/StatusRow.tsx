import React from "react";
import { Text, View } from "react-native";

import { styles } from "../styles/pocStyles";

type StatusRowProps = {
  label: string;
  value: string;
};

export function StatusRow({ label, value }: StatusRowProps) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}
