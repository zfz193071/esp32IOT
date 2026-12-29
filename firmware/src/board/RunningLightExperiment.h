#pragma once

#include <cstdint>

#include "GpioPort.h"
#include "../input/ButtonDebouncer.h"

namespace esp32fan {

struct RunningLightProfile {
    int ledGpios[8] = {-1, -1, -1, -1, -1, -1, -1, -1};
    int buttonGpios[4] = {-1, -1, -1, -1};
    bool ledActiveHigh = true;
    bool buttonActiveLow = true;
};

enum class RunningLightButton { K1, K2, K3, K4 };

// D1..D8 chase experiment. The four buttons are deliberately mapped here,
// rather than in the GPIO adapter, so the mapping is easy to change:
// K1 pause/resume, K2 slower, K3 faster, K4 reverse direction.
class RunningLightExperiment {
public:
    RunningLightExperiment(GpioPort& gpio, const RunningLightProfile& profile,
                           std::uint32_t debounceMs, std::uint32_t stepMs);

    bool initialize();
    void update(std::uint32_t nowMs);
    bool running() const { return running_; }
    bool forward() const { return direction_ > 0; }
    std::uint32_t stepMs() const { return stepMs_; }
    int activeLed() const { return activeLed_; }

private:
    bool valid() const;
    void showActiveLed();
    void handleButton(RunningLightButton button);

    GpioPort& gpio_;
    const RunningLightProfile profile_;
    std::uint32_t stepMs_;
    ButtonDebouncer buttons_[4];
    bool initialized_ = false;
    bool running_ = true;
    int direction_ = 1;
    int activeLed_ = 0;
    std::uint32_t lastStepMs_ = 0;
};

} // namespace esp32fan
