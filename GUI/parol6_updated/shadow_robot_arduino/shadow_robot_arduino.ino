/*
 * PAROL6 Shadow Robot - 3 Joint Follower
 * 
 * This Arduino sketch receives joint positions from the PC and moves
 * 3 NEMA 17 stepper motors to mirror PAROL6's base, shoulder, and elbow.
 * 
 * Hardware:
 * - 3x NEMA 17 stepper motors
 * - 3x A4988 stepper drivers
 * - Arduino Uno/Mega
 * - 12V power supply (2-3A)
 * 
 * Wiring:
 * Motor 1 (Base):     STEP=2, DIR=5
 * Motor 2 (Shoulder): STEP=3, DIR=6  
 * Motor 3 (Elbow):    STEP=4, DIR=7
 * ENABLE (all):       Pin 8 (or GND for always enabled)
 * 
 * Serial Protocol:
 * Receives: "J0:1000,J1:500,J2:-200\n"
 * Where J0, J1, J2 are target positions in steps
 */

#include <AccelStepper.h>

// Pin definitions
#define MOTOR1_STEP 2
#define MOTOR1_DIR  3
#define MOTOR2_STEP 4
#define MOTOR2_DIR  5
#define MOTOR3_STEP 6
#define MOTOR3_DIR  7
#define ENABLE_PIN  8

// Create stepper objects
AccelStepper motor1(AccelStepper::DRIVER, MOTOR1_STEP, MOTOR1_DIR);
AccelStepper motor2(AccelStepper::DRIVER, MOTOR2_STEP, MOTOR2_DIR);
AccelStepper motor3(AccelStepper::DRIVER, MOTOR3_STEP, MOTOR3_DIR);

// Serial input buffer
String inputString = "";
boolean stringComplete = false;

void setup() {
  Serial.begin(115200);
  
  // Set enable pin
  pinMode(ENABLE_PIN, OUTPUT);
  digitalWrite(ENABLE_PIN, LOW); // Enable drivers (LOW = enabled for A4988)
  
  // Configure motor speeds and accelerations
  motor1.setMaxSpeed(2000);
  motor1.setAcceleration(1000);
  
  motor2.setMaxSpeed(2000);
  motor2.setAcceleration(1000);
  
  motor3.setMaxSpeed(2000);
  motor3.setAcceleration(1000);
  
  // Reserve space for serial input
  inputString.reserve(200);
  
  Serial.println("PAROL6 Shadow Robot Ready!");
  Serial.println("Waiting for commands...");
}

void loop() {
  // Check for serial input
  if (stringComplete) {
    parseCommand(inputString);
    inputString = "";
    stringComplete = false;
  }
  
  // Run motors (non-blocking)
  motor1.run();
  motor2.run();
  motor3.run();
}

// Serial event handler
void serialEvent() {
  while (Serial.available()) {
    char inChar = (char)Serial.read();
    inputString += inChar;
    
    if (inChar == '\n') {
      stringComplete = true;
    }
  }
}

// Parse incoming command
// Format: "J0:1000,J1:500,J2:-200"
void parseCommand(String cmd) {
  cmd.trim();
  
  // Parse J0 (motor 1)
  int j0_idx = cmd.indexOf("J0:");
  if (j0_idx >= 0) {
    int comma = cmd.indexOf(',', j0_idx);
    String val = cmd.substring(j0_idx + 3, comma);
    long pos = val.toInt();
    motor1.moveTo(pos);
  }
  
  // Parse J1 (motor 2)
  int j1_idx = cmd.indexOf("J1:");
  if (j1_idx >= 0) {
    int comma = cmd.indexOf(',', j1_idx);
    String val = cmd.substring(j1_idx + 3, comma);
    long pos = val.toInt();
    motor2.moveTo(pos);
  }
  
  // Parse J2 (motor 3)
  int j2_idx = cmd.indexOf("J2:");
  if (j2_idx >= 0) {
    String val = cmd.substring(j2_idx + 3);
    val.trim();
    long pos = val.toInt();
    motor3.moveTo(pos);
  }
  
  // Debug output
  Serial.print("Moving to: ");
  Serial.print(motor1.targetPosition());
  Serial.print(", ");
  Serial.print(motor2.targetPosition());
  Serial.print(", ");
  Serial.println(motor3.targetPosition());
}
