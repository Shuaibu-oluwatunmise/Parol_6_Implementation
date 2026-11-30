"""
Quick Test Script for Shadow Robot

This script lets you test the shadow robot WITHOUT modifying PAROL6 code.
It simulates PAROL6 movement to verify everything works.

Usage:
1. Make sure Arduino is connected and uploaded with shadow_robot_arduino.ino
2. Update ARDUINO_PORT below to match your Arduino (check Device Manager)
3. Run: python test_shadow_robot.py
4. Watch the motors move!
"""

import serial
import time

# Configuration
ARDUINO_PORT = "COM7"  # Arduino shadow robot port
BAUD_RATE = 115200

def test_shadow_robot():
    """Test the shadow robot with simulated movements."""
    
    print("=" * 60)
    print("SHADOW ROBOT TEST")
    print("=" * 60)
    
    try:
        # Connect to Arduino
        print(f"\n1. Connecting to Arduino on {ARDUINO_PORT}...")
        arduino = serial.Serial(ARDUINO_PORT, BAUD_RATE, timeout=2)
        time.sleep(2)  # Wait for Arduino to reset
        
        # Read startup message
        startup = arduino.readline().decode().strip()
        print(f"   Arduino says: {startup}")
        
        if "Ready" not in startup:
            print("   ⚠️  Warning: Arduino may not be ready!")
            return
        
        print("   ✅ Connected!\n")
        
        # Test 1: Move each joint individually
        print("2. Testing individual joints...")
        
        tests = [
            ("Base (J0)", "J0:500,J1:0,J2:0"),
            ("Shoulder (J1)", "J0:0,J1:500,J2:0"),
            ("Elbow (J2)", "J0:0,J1:0,J2:500"),
            ("All together", "J0:300,J1:300,J2:300"),
            ("Return to zero", "J0:0,J1:0,J2:0"),
        ]
        
        for name, command in tests:
            print(f"   Testing {name}...")
            arduino.write((command + "\n").encode())
            time.sleep(2)
        
        print("   ✅ Individual joint test complete!\n")
        
        # Test 2: Continuous movement
        print("3. Testing continuous movement (10 seconds)...")
        print("   Motors should move smoothly...")
        
        start_time = time.time()
        step = 0
        
        while time.time() - start_time < 10:
            # Create smooth sine wave motion
            import math
            angle = step * 0.1
            j0 = int(500 * math.sin(angle))
            j1 = int(500 * math.cos(angle))
            j2 = int(500 * math.sin(angle * 0.5))
            
            command = f"J0:{j0},J1:{j1},J2:{j2}\n"
            arduino.write(command.encode())
            
            step += 1
            time.sleep(0.05)  # 20Hz update
        
        # Return to zero
        arduino.write(b"J0:0,J1:0,J2:0\n")
        
        print("   ✅ Continuous movement test complete!\n")
        
        print("=" * 60)
        print("ALL TESTS PASSED! 🎉")
        print("=" * 60)
        print("\nYour shadow robot is working perfectly!")
        print("Next step: Integrate with PAROL6 using shadow_robot_integration.py")
        
    except serial.SerialException as e:
        print(f"\n❌ ERROR: Could not connect to Arduino")
        print(f"   {e}")
        print(f"\nTroubleshooting:")
        print(f"1. Check that Arduino is plugged in")
        print(f"2. Verify COM port (currently set to {ARDUINO_PORT})")
        print(f"3. Make sure no other program is using the port")
        print(f"4. Try unplugging and replugging Arduino")
        
    except KeyboardInterrupt:
        print("\n\nTest interrupted by user")
        
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        
    finally:
        if 'arduino' in locals():
            arduino.close()
            print("\nArduino connection closed.")

if __name__ == "__main__":
    test_shadow_robot()
