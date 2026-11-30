import random

# Joint limits for each joint in degrees
joint_limits_degree = [
    [-123.046875, 123.046875],  # Joint 1
    [-145.0088, -3.375],        # Joint 2
    [107.866, 287.8675],        # Joint 3
    [-105.46975, 105.46975],    # Joint 4
    [-90, 90],                  # Joint 5
    [0, 360]                    # Joint 6
]

# Function to generate random target values within the limits
def generate_random_targets(limits):
    return [round(random.uniform(limit[0], limit[1]), 3) for limit in limits]

# Open a file to write the commands
with open("MoveJointCommands.txt", "w") as file:
    # Write the Begin() command
    file.write("Begin()\n")
    
    for i in range(6):
        # Generate random joint angles
        random_joint_angles = generate_random_targets(joint_limits_degree)

        # Insert the values into the MoveJoint function call
        move_joint_command = f"MoveJoint({', '.join(map(str, random_joint_angles))}, t=5)"
        
        # Write the MoveJoint command to the file
        file.write(move_joint_command + "\n")
        
        # Write the Delay(1) command to the file, except after the last MoveJoint
        if i < 5:
            file.write("Delay(1)\n")
    
    # Write the Loop() command
    file.write("Loop()\n")
import random

# Joint limits for each joint in degrees
joint_limits_degree = [
    [-123.046875, 123.046875],  # Joint 1
    [-145.0088, -3.375],        # Joint 2
    [107.866, 287.8675],        # Joint 3
    [-105.46975, 105.46975],    # Joint 4
    [-90, 90],                  # Joint 5
    [0, 360]                    # Joint 6
]

# Function to generate random target values within the limits
def generate_random_targets(limits):
    return [round(random.uniform(limit[0], limit[1]), 3) for limit in limits]

# Function to write MoveJoint commands to a file
def generate_move_joint_commands(filename="MoveJointCommands.txt"):
    with open(filename, "w") as file:
        # Write the Begin() command
        file.write("Begin()\n")
        
        for i in range(6):
            # Generate random joint angles
            random_joint_angles = generate_random_targets(joint_limits_degree)

            # Insert the values into the MoveJoint function call
            move_joint_command = f"MoveJoint({', '.join(map(str, random_joint_angles))}, t=5)"
            
            # Write the MoveJoint command to the file
            file.write(move_joint_command + "\n")
            
            # Write the Delay(1) command to the file, except after the last MoveJoint
            if i < 5:
                file.write("Delay(1)\n")
        
        # Write the Loop() command
        file.write("Loop()\n")

# Call the function to generate the file
# generate_move_joint_commands()
