#include "RunningLightExperiment.h"

namespace esp32fan {
namespace {
constexpr std::uint32_t kMinimumStepMs = 50;
constexpr std::uint32_t kMaximumStepMs = 2000;
}

RunningLightExperiment::RunningLightExperiment(GpioPort& gpio,
                                               const RunningLightProfile& profile,
                                               std::uint32_t debounceMs,
                                               std::uint32_t stepMs)
    : gpio_(gpio), profile_(profile),
      stepMs_(stepMs < kMinimumStepMs ? kMinimumStepMs :
              (stepMs > kMaximumStepMs ? kMaximumStepMs : stepMs)),
      buttons_{ButtonDebouncer(debounceMs), ButtonDebouncer(debounceMs),
               ButtonDebouncer(debounceMs), ButtonDebouncer(debounceMs)} {}

bool RunningLightExperiment::valid() const {
    for (int i = 0; i < 8; ++i) {
        if (profile_.ledGpios[i] < 0 || profile_.ledGpios[i] > 39) return false;
        for (int j = 0; j < i; ++j)
            if (profile_.ledGpios[i] == profile_.ledGpios[j]) return false;
    }
    for (int i = 0; i < 4; ++i) {
        if (profile_.buttonGpios[i] < 0 || profile_.buttonGpios[i] > 39) return false;
        for (int j = 0; j < 8; ++j)
            if (profile_.buttonGpios[i] == profile_.ledGpios[j]) return false;
        for (int j = 0; j < i; ++j)
            if (profile_.buttonGpios[i] == profile_.buttonGpios[j]) return false;
    }
    return true;
}

bool RunningLightExperiment::initialize() {
    if (!valid()) return false;
    if (initialized_) return true;
    for (int i = 0; i < 8; ++i) {
        const bool on = i == activeLed_;
        gpio_.configureOutput(profile_.ledGpios[i], on == profile_.ledActiveHigh);
    }
    for (int i = 0; i < 4; ++i)
        gpio_.configureInput(profile_.buttonGpios[i], profile_.buttonActiveLow);
    initialized_ = true;
    lastStepMs_ = 0;
    showActiveLed();
    return true;
}

void RunningLightExperiment::showActiveLed() {
    for (int i = 0; i < 8; ++i) {
        const bool on = i == activeLed_;
        gpio_.write(profile_.ledGpios[i], on == profile_.ledActiveHigh);
    }
}

void RunningLightExperiment::handleButton(RunningLightButton button) {
    switch (button) {
    case RunningLightButton::K1:
        running_ = !running_;
        break;
    case RunningLightButton::K2:
        stepMs_ = stepMs_ >= kMaximumStepMs - 50 ? kMaximumStepMs : stepMs_ + 50;
        break;
    case RunningLightButton::K3:
        stepMs_ = stepMs_ <= kMinimumStepMs + 50 ? kMinimumStepMs : stepMs_ - 50;
        break;
    case RunningLightButton::K4:
        direction_ = -direction_;
        break;
    }
}

void RunningLightExperiment::update(std::uint32_t nowMs) {
    if (!initialized_) return;
    for (int i = 0; i < 4; ++i) {
        const bool high = gpio_.read(profile_.buttonGpios[i]);
        if (buttons_[i].update(profile_.buttonActiveLow ? !high : high, nowMs))
            handleButton(static_cast<RunningLightButton>(i));
    }
    if (!running_) return;
    if (static_cast<std::uint32_t>(nowMs - lastStepMs_) < stepMs_) return;
    lastStepMs_ = nowMs;
    activeLed_ = (activeLed_ + direction_ + 8) % 8;
    showActiveLed();
}
} // namespace esp32fan
