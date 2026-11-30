import requests

ESP32_IP = 'http://192.168.4.1'

def set_servo_position(position):
    """
    Sends a command to the ESP32 to set the servo position.

    :param position: The desired servo position (0 to 180 degrees)
    """
    if not 0 <= position <= 180:
        print("Position must be between 0 and 180 degrees")
        return

    url = f"{ESP32_IP}/control"
    params = {'position': position}
    try:
        response = requests.get(url, params=params)
        if response.status_code == 200:
            print(f"Servo position set to {position}")
        else:
            print(f"Failed to set servo position: {response.status_code}, {response.text}")
    except requests.RequestException as e:
        print(f"Error communicating with ESP32: {e}")

if __name__ == "__main__":
    # Example usage: set servo position to 90 degrees
    set_servo_position(180)