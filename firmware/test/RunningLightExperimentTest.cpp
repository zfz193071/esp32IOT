#include "board/RunningLightExperiment.h"
#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>

using namespace esp32fan;
static void check(bool ok, const char* message) {
    if (!ok) { std::cerr << "FAIL: " << message << '\n'; std::exit(1); }
}

class FakeGpio : public GpioPort {
public:
    bool buttonHigh[4] = {true, true, true, true};
    std::vector<std::string> events;
    void configureOutput(int pin, bool level) override {
        events.push_back("output " + std::to_string(pin) + (level ? " high" : " low"));
    }
    void configureInput(int pin, bool pullUp) override {
        events.push_back("input " + std::to_string(pin) + (pullUp ? " pullup" : " floating"));
    }
    bool read(int pin) override {
        for (int i = 0; i < 4; ++i) if (pin == 20 + i) return buttonHigh[i];
        check(false, "unexpected input pin");
        return true;
    }
    void write(int pin, bool level) override {
        events.push_back("write " + std::to_string(pin) + (level ? " high" : " low"));
    }
};

static RunningLightProfile profile() {
    RunningLightProfile p;
    for (int i = 0; i < 8; ++i) p.ledGpios[i] = 10 + i;
    for (int i = 0; i < 4; ++i) p.buttonGpios[i] = 20 + i;
    return p;
}

static void release(RunningLightExperiment& lights, std::uint32_t& now) {
    lights.update(now);
    now += 20;
    lights.update(now);
}

static void press(FakeGpio& gpio, RunningLightExperiment& lights, int button,
                  std::uint32_t& now) {
    gpio.buttonHigh[button] = false;
    lights.update(++now);
    now += 20;
    lights.update(now);
    gpio.buttonHigh[button] = true;
    lights.update(++now);
    now += 20;
    lights.update(now);
}

int main() {
    FakeGpio gpio;
    RunningLightExperiment lights(gpio, profile(), 20, 100);
    check(lights.initialize(), "valid profile initializes");
    check(lights.activeLed() == 0 && lights.running(), "D1 is initially active");
    std::uint32_t now = 0;
    release(lights, now); // arm all buttons
    now += 100;
    lights.update(now);
    check(lights.activeLed() == 1, "light advances from D1 to D2");
    press(gpio, lights, 0, now);
    check(!lights.running(), "K1 pauses the sequence");
    const int paused = lights.activeLed();
    now += 1000;
    lights.update(now);
    check(lights.activeLed() == paused, "paused sequence does not advance");
    press(gpio, lights, 0, now);
    check(lights.running(), "K1 resumes the sequence");
    press(gpio, lights, 1, now);
    check(lights.stepMs() == 150, "K2 slows down");
    press(gpio, lights, 2, now);
    check(lights.stepMs() == 100, "K3 speeds up");
    check(lights.forward(), "default direction is forward");
    press(gpio, lights, 3, now);
    check(!lights.forward(), "K4 reverses direction");
    std::cout << "PASS: running light and four-button controls (host GPIO only)\n";
}
