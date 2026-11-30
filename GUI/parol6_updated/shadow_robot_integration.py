"""
PAROL6 Shadow Robot Integration

Add this code to Serial_sender_good_latest.py to enable shadow robot mirroring.

This creates a separate process that reads Position_in and sends to Arduino.
"""

import serial
import time
import multiprocessing

def shadow_robot_process(Position_in, arduino_port="COM5", baud_rate=115200):
    """
    Separate process that mirrors PAROL6 joints to shadow robot.
    
    Args:
        Position_in: Shared multiprocessing array with PAROL6 joint positions
        arduino_port: COM port for Arduino (default COM5)
        baud_rate: Serial baud rate (default 115200)
    """
    try:
        # Connect to Arduino
        print(f"[Shadow Robot] Connecting to Arduino on {arduino_port}...")
        arduino = serial.Serial(arduino_port, baud_rate, timeout=1)
        time.sleep(2)  # Wait for Arduino reset
        
        # Read startup message
        startup_msg = arduino.readline().decode().strip()
        print(f"[Shadow Robot] {startup_msg}")
        
        if "Ready" not in startup_msg:
            print("[Shadow Robot] Warning: Arduino may not be ready")
        
        print("[Shadow Robot] Starting real-time mirroring...")
        
        last_positions = [0, 0, 0]
        update_interval = 0.05  # 20Hz update rate
        
        while True:
            # Read current positions from PAROL6 (joints 0, 1, 2)
            current_positions = [
                Position_in[0],  # Base
                Position_in[1],  # Shoulder  
                Position_in[2]   # Elbow
            ]
            
            # Only send if positions changed (reduce serial traffic)
            if current_positions != last_positions:
                # Send command to Arduino
                command = f"J0:{current_positions[0]},J1:{current_positions[1]},J2:{current_positions[2]}\n"
                arduino.write(command.encode())
                
                last_positions = current_positions.copy()
            
            time.sleep(update_interval)
            
    except KeyboardInterrupt:
        print("[Shadow Robot] Stopping...")
    except Exception as e:
        print(f"[Shadow Robot] Error: {e}")
    finally:
        if 'arduino' in locals():
            arduino.close()
        print("[Shadow Robot] Process ended.")


# ============================================================================
# HOW TO INTEGRATE INTO Serial_sender_good_latest.py:
# ============================================================================
#
# 1. Add this import at the top of the file (around line 10):
#    from shadow_robot_integration import shadow_robot_process
#
# 2. After creating Position_in array (around line 2700), add:
#    
#    # Start shadow robot process
#    shadow_process = multiprocessing.Process(
#        target=shadow_robot_process,
#        args=(Position_in, "COM5", 115200)  # Adjust COM port as needed
#    )
#    shadow_process.daemon = True
#    shadow_process.start()
#
# 3. That's it! The shadow robot will now mirror joints 0, 1, 2 automatically.
#
# ============================================================================


if __name__ == "__main__":
    # Test the shadow robot independently
    print("Shadow Robot Test Mode")
    print("=" * 50)
    
    # Create a test Position_in array
    Position_in = multiprocessing.Array("i", [0, 0, 0, 0, 0, 0], lock=False)
    
    # Start shadow robot
    shadow_process = multiprocessing.Process(
        target=shadow_robot_process,
        args=(Position_in, "COM5", 115200)
    )
    shadow_process.start()
    
    # Simulate PAROL6 movement for testing
    try:
        print("\nSimulating PAROL6 movement...")
        print("Press Ctrl+C to stop\n")
        
        step = 0
        while True:
            # Simulate joint movement
            Position_in[0] = step * 10  # Base
            Position_in[1] = step * 5   # Shoulder
            Position_in[2] = step * 3   # Elbow
            
            print(f"PAROL6 Positions: J0={Position_in[0]}, J1={Position_in[1]}, J2={Position_in[2]}")
            
            step += 1
            if step > 100:
                step = 0
            
            time.sleep(0.5)
            
    except KeyboardInterrupt:
        print("\nStopping test...")
        shadow_process.terminate()
        shadow_process.join()
        print("Test complete.")
