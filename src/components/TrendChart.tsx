//src/components/TrendChart.tsx
import { borderWidth, radius, spacing } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { formatDateShort } from "@/utils/date";
import type { ChartSeries } from "@/utils/health";
import { useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import Svg, { Circle, Line, Polyline } from "react-native-svg";
import { AppText } from "./AppText";

interface Props {
  series: ChartSeries[];
  unit: string;
  /** Spoken summary. The chart itself is not navigable; the readings list is the text alternative. */
  accessibilityLabel: string;
}

const HEIGHT = 180;
const PAD = 12;
const DOT = 4;

const fmt = (n: number) => String(Number(n.toFixed(1)));

/**
 * Simple line chart. A second series is dashed and named in a legend, so the
 * lines are told apart by pattern and label, not colour alone.
 */
export function TrendChart({ series, unit, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);

  const points = series.flatMap((s) => s.points);
  if (points.length === 0) return null;

  const ys = points.map((p) => p.y);
  const ts = points.map((p) => p.t);
  let min = Math.min(...ys);
  let max = Math.max(...ys);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const margin = (max - min) * 0.1;
  min -= margin;
  max += margin;
  const tMin = Math.min(...ts);
  const tMax = Math.max(...ts);

  const x = (t: number) =>
    tMax === tMin ? width / 2 : PAD + ((t - tMin) / (tMax - tMin)) * (width - PAD * 2);
  const y = (v: number) => PAD + (1 - (v - min) / (max - min)) * (HEIGHT - PAD * 2);
  const lineColor = (i: number) => (i === 0 ? colors.primary : colors.textSecondary);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel} style={styles.wrap}>
      <View style={[styles.frame, { borderColor: colors.borderStrong, backgroundColor: colors.surface }]}>
        <View style={styles.yLabels}>
          <AppText variant="caption">{fmt(max)}</AppText>
          <AppText variant="caption">{fmt(min)}</AppText>
        </View>
        <View
          style={styles.plot}
          onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        >
          {width > 0 && (
            <Svg width={width} height={HEIGHT}>
              {[0, 0.5, 1].map((f) => (
                <Line
                  key={f}
                  x1={0}
                  x2={width}
                  y1={PAD + f * (HEIGHT - PAD * 2)}
                  y2={PAD + f * (HEIGHT - PAD * 2)}
                  stroke={colors.border}
                  strokeWidth={1}
                />
              ))}
              {series.map((s, i) => (
                <Polyline
                  key={s.label}
                  points={s.points.map((p) => `${x(p.t)},${y(p.y)}`).join(" ")}
                  fill="none"
                  stroke={lineColor(i)}
                  strokeWidth={3}
                  strokeDasharray={s.dashed ? "6 4" : undefined}
                />
              ))}
              {series.map((s, i) =>
                s.points.map((p) => (
                  <Circle
                    key={`${s.label}-${p.t}`}
                    cx={x(p.t)}
                    cy={y(p.y)}
                    r={DOT}
                    fill={colors.background}
                    stroke={lineColor(i)}
                    strokeWidth={2}
                  />
                ))
              )}
            </Svg>
          )}
        </View>
      </View>

      <View style={styles.xLabels}>
        <AppText variant="caption" color="textSecondary">
          {formatDateShort(new Date(tMin))}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {formatDateShort(new Date(tMax))}
        </AppText>
      </View>

      <View style={styles.legend}>
        {series.length > 1 &&
          series.map((s, i) => (
            <View key={s.label} style={styles.legendItem}>
              <View
                style={[
                  styles.sample,
                  { borderColor: lineColor(i), borderStyle: s.dashed ? "dashed" : "solid" },
                ]}
              />
              <AppText variant="caption">{s.label}</AppText>
            </View>
          ))}
        <AppText variant="caption" color="textSecondary">{`Unit: ${unit}`}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  frame: {
    flexDirection: "row",
    borderWidth: borderWidth.thin,
    borderRadius: radius.md,
    overflow: "hidden",
    paddingLeft: spacing.sm,
  },
  yLabels: { justifyContent: "space-between", paddingVertical: spacing.xs },
  plot: { flex: 1, height: HEIGHT },
  xLabels: { flexDirection: "row", justifyContent: "space-between" },
  legend: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.md },
  legendItem: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  sample: { width: 24, height: 0, borderTopWidth: 3 },
});
