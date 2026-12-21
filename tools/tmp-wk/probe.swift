import Foundation
import HealthKit
import WorkoutKit
let acts: [(String, HKWorkoutActivityType)] = [("running",.running),("cycling",.cycling),("swimming",.swimming),("walking",.walking),("traditionalStrength",.traditionalStrengthTraining),("functionalStrength",.functionalStrengthTraining),("HIIT",.highIntensityIntervalTraining),("mixedCardio",.mixedCardio),("crossTraining",.crossTraining),("core",.coreTraining),("other",.other)]
print("max", WorkoutScheduler.maxAllowedScheduledWorkoutCount, "supported", WorkoutScheduler.isSupported)
for (n,a) in acts {
  for (ln,l) in [("indoor",HKWorkoutSessionLocationType.indoor),("outdoor",.outdoor),("unknown",.unknown)] {
    let c = CustomWorkout.supportsActivity(a)
    let g: [(String, WorkoutGoal)] = [("open",.open),("time",.time(60,.seconds)),("dist",.distance(400,.meters))]
    let gs = g.map { "\($0.0)=\(CustomWorkout.supportsGoal($0.1, activity: a, location: l))/single=\(SingleGoalWorkout.supportsGoal($0.1, activity: a, location: l))" }.joined(separator: " ")
    let hr = CustomWorkout.supportsAlert(HeartRateRangeAlert(target: Measurement(value: 120, unit: UnitFrequency(symbol: "bpm", converter: UnitConverterLinear(coefficient: 1/60)))...Measurement(value: 140, unit: UnitFrequency(symbol: "bpm", converter: UnitConverterLinear(coefficient: 1/60)))), activity: a, location: l)
    let sp = CustomWorkout.supportsAlert(SpeedRangeAlert(target: Measurement(value: 2.5, unit: UnitSpeed.metersPerSecond)...Measurement(value: 3, unit: UnitSpeed.metersPerSecond), metric: .current), activity: a, location: l)
    print(n, ln, "custom=\(c)", gs, "hrRange=\(hr) speed=\(sp)")
  }
}
