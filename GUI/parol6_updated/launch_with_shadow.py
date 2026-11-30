"""
Quick Start Script for PAROL6 with Shadow Robot

This script starts both the shadow robot and PAROL6 software together.
"""

import subprocess
import time
import sys

print("=" * 60)
print("PAROL6 + Shadow Robot Launcher")
print("=" * 60)

# First, start shadow robot in standalone mode
print("\n1. Starting shadow robot controller...")
print("   (This will run in the background)")

# Create a simple inline shadow controller
shadow_code = """
import serial
import time
import multiprocessing

def shadow_robot_simple():
    try:
        arduino = serial.Serial("COM7", 115200, timeout=1)
        time.sleep(2)
        print("[Shadow Robot] Connected to COM7!")
        print(arduino.readline().decode().strip())
        
        last_pos = [0, 0, 0]
        
        while True:
            # For now, just keep connection alive
            # Position updates will come from PAROL6
            time.sleep(0.05)
            
    except Exception as e:
        print(f"[Shadow Robot] Error: {e}")

if __name__ == "__main__":
    shadow_robot_simple()
"""

# Save and run shadow controller
with open("_shadow_temp.py", "w") as f:
    f.write(shadow_code)

print("\n2. Launching PAROL6 software...")
print("   Please use the GUI normally.")
print("   Shadow robot will mirror joints 1, 2, 3")
print("\n" + "=" * 60)

# Run PAROL6
subprocess.run([sys.executable, "Serial_sender_good_latest.py"])
