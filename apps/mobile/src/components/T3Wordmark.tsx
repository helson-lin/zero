import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function T3Wordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  const aspectRatio = 90 / 84;
  return (
    <Svg
      // oxlint-disable-next-line t3code/no-untranslated-copy -- product wordmark
      accessibilityLabel="Zero"
      height={props.height}
      width={props.height * aspectRatio}
      viewBox="19 22 90 84"
    >
      <ThemedPath
        d="M 56 22 H 46.5 C 34.5 22 29 27.8 29 38.5 V 51 C 29 57.2 25.2 61 19 62.6 L 19 65.4 C 25.2 67 29 70.8 29 77 V 89.5 C 29 100.2 34.5 106 46.5 106 H 56 V 97.5 H 47.5 C 40.5 97.5 37.5 94.5 37.5 87.5 V 74.5 C 37.5 68.8 35.2 65.5 30.2 64 C 35.2 62.5 37.5 59.2 37.5 53.5 V 40.5 C 37.5 33.5 40.5 30.5 47.5 30.5 H 56 Z M 72 22 H 81.5 C 93.5 22 99 27.8 99 38.5 V 51 C 99 57.2 102.8 61 109 62.6 L 109 65.4 C 102.8 67 99 70.8 99 77 V 89.5 C 99 100.2 93.5 106 81.5 106 H 72 V 97.5 H 80.5 C 87.5 97.5 90.5 94.5 90.5 87.5 V 74.5 C 90.5 68.8 92.8 65.5 97.8 64 C 92.8 62.5 90.5 59.2 90.5 53.5 V 40.5 C 90.5 33.5 87.5 30.5 80.5 30.5 H 72 Z M 54.52 83.22 L 79.52 49.22 L 73.48 44.78 L 48.48 78.78 Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      />
    </Svg>
  );
}
