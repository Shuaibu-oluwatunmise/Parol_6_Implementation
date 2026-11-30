import tkinter as tk
import requests
import time
import threading

# Function to get data from the Flask server
def fetch_data():
    while True:
        try:
            # Replace with your Flask endpoint
            response = requests.get('http://your-flask-server-address/data-endpoint')
            if response.status_code == 200:
                data = response.json()  # Assuming the data is returned as a JSON object
                x, y, z = data['x'], data['y'], data['z']
                rx, ry, rz = data['rx'], data['ry'], data['rz']
                formatted_data = f"MoveCartRelTFR({x}, {y}, {z}, {rx}, {ry}, {rz})"
                update_textbox(formatted_data)
        except Exception as e:
            print(f"Error fetching data: {e}")
        time.sleep(2)  # Wait for 2 seconds before the next request

# Function to update the GUI's text box
def update_textbox(data):
    textbox.insert(tk.END, data + "\n")  # Add new data to the text box

# Function to start the fetching process in a separate thread
def start_fetching():
    fetch_thread = threading.Thread(target=fetch_data)
    fetch_thread.daemon = True
    fetch_thread.start()

# Set up the GUI
root = tk.Tk()
root.title("Data Receiver")

textbox = tk.Text(root, height=20, width=60)
textbox.pack()

# Start fetching data when the GUI starts
start_fetching()

# Start the GUI loop
root.mainloop()
