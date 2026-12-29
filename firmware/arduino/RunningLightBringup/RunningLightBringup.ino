// D1..D8 and K1..K4 running-light experiment.
// The pin numbers below are a wiring profile, not a universal ESP32 pin map.
#include <Arduino.h>
#include "../../src/board/ArduinoGpioPort.h"
#include "../../src/board/RunningLightExperiment.h"
#include "../../src/board/ArduinoGpioPort.cpp"
#include "../../src/board/RunningLightExperiment.cpp"
#include "../../src/input/ButtonDebouncer.cpp"

esp32fan::RunningLightProfile runningLightProfile() {
  esp32fan::RunningLightProfile profile;
  // Fill these eight values according to the actual D1..D8 jumpers.
  const int leds[8] = {15, 2, 4, 16, 17, 5, 18, 19};
  for (int i = 0; i < 8; ++i) profile.ledGpios[i] = leds[i];
  profile.buttonGpios[0] = 14; // K1
  profile.buttonGpios[1] = 27; // K2
  profile.buttonGpios[2] = 26; // K3
  profile.buttonGpios[3] = 25; // K4
  profile.ledActiveHigh = true;
  profile.buttonActiveLow = true;
  return profile;
}

esp32fan::ArduinoGpioPort gpio;
esp32fan::RunningLightExperiment lights(gpio, runningLightProfile(), 20, 300);

void setup() {
  Serial.begin(115200);
  Serial.println("ESP32_RUNNING_LIGHT_BRINGUP v1");
  if (!lights.initialize()) {
    Serial.println("Running light disabled; check D1..D8/K1..K4 pin profile");
  } else {
    Serial.println("Ready: K1 pause, K2 slower, K3 faster, K4 reverse");
  }
}

void loop() {
  lights.update(millis());
  delay(1);
}
