"""
PAROL6 Shadow Robot - Python Integration

This script reads joint positions from PAROL6 and sends them to Arduino
to make the 3 shadow motors mirror joints 0, 1, 2 (Base, Shoulder, Elbow).

Requirements:
- PAROL6 running on COM4
- Arduino shadow robot on COM5 (or whichever port)
- pyserial installed
"""

import serial
import time
import multiprocessing

# Configuration
PAROL6_PORT = "COM4"  # Adjust if needed
ARDUINO_PORT = "COM5"  # Adjust to your Arduino port
BAUD_RATE = 115200
UPDATE_RATE = 0.05  # 20Hz update rate (50ms)

def read_parol6_positions(Position_in):
    """
    This function would normally read from PAROL6's shared memory.
    For now, we'll create a simple version that you can integrate.
    """
    # TODO: Import and access Position_in from Serial_sender_good_latest.py
    # This is a placeholder - you'll need to integrate with your existing code
    pass

def shadow_robot_controller(arduino_port):
    """
    Main controller that reads PAROL6 positions and sends to Arduino.
    """
    try:
        # Connect to Arduino
        print(f"Connecting to Arduino on {arduino_port}...")
        arduino = serial.Serial(arduino_port, BAUD_RATE, timeout=1)
        time.sleep(2)  # Wait for Arduino to reset
        
        print("Arduino connected!")
        print(arduino.readline().decode().strip())  # Should print "PAROL6 Shadow Robot Ready!"
        
        # Main loop
        print("Starting shadow robot control...")
        print("Press Ctrl+C to stop")
        
        while True:
            # TODO: Read actual positions from PAROL6
            # For now, this is a placeholder
            # You need to access Position_in from the main PAROL6 script
            
            # Example: Send positions to Arduino
            # j0, j1, j2 = Position_in[0], Position_in[1], Position_in[2]
            # command = f"J0:{j0},J1:{j1},J2:{j2}\n"
            # arduino.write(command.encode())
            
            # For testing, you can manually set positions:
            # arduino.write(b"J0:100,J1:200,J2:300\n")
            
            time.sleep(UPDATE_RATE)
            
    except KeyboardInterrupt:
        print("\nStopping shadow robot...")
    except Exception as e:
        print(f"Error: {e}")
    finally:
        if 'arduino' in locals():
            arduino.close()
        print("Shadow robot stopped.")

if __name__ == "__main__":
    # First, verify Arduino connection
    print("Testing Arduino connection...")
    try:
        test_serial = serial.Serial(ARDUINO_PORT, BAUD_RATE, timeout=2)
        time.sleep(2)
        response = test_serial.readline().decode().strip()
        print(f"Arduino says: {response}")
        test_serial.close()
        
        if "Ready" in response:
            print("\n✅ Arduino is ready!")
            print("\nNOTE: This is a template script.")
            print("You need to integrate it with Serial_sender_good_latest.py")
            print("to access the actual Position_in values from PAROL6.")
            
            # Uncomment to run the controller:
            # shadow_robot_controller(ARDUINO_PORT)
        else:
            print("⚠️ Arduino not responding correctly")
            
    except serial.SerialException as e:
        print(f"❌ Could not connect to Arduino on {ARDUINO_PORT}")
        print(f"Error: {e}")
        print("\nMake sure:")
        print("1. Arduino is plugged in")
        print("2. Correct COM port selected")
        print("3. No other program is using the port")
