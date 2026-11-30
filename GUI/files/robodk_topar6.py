def convert_robodk_to_parol6(robodk_script_path, output_path, delay_time='1'):
    # Read the RoboDK script from the input file
    with open(robodk_script_path, 'r') as file:
        lines = file.readlines()

    contains_motion_commands = any('MoveJoint' in line and 'MoveL' not in line for line in lines)

    if contains_motion_commands:
        with open(output_path, 'w') as file:
            file.writelines(lines)
        return

    # Prepare the output list to hold the converted commands
    converted_lines = ["Begin()"]  # Start every output file with 'Begin()'
    
    # Iterate through each line in the RoboDK script
    for i, line in enumerate(lines):
        line = line.strip()
        if 'MoveJ' in line or 'MoveL' in line:
            # Check for Pose parameters
            if 'Pose(' in line:
                start = line.find('Pose(')
                end = line.find(')', start)
                params = line[start+5:end]  # Offset to remove 'Pose('
                command = "MovePose"
            else:
                # Locate the 'Joints(' part and extract its contents
                start = line.find('Joints(')
                end = line.find(')', start)
                params = line[start+7:end]  # Offset to remove 'Joints('
                params_list = params.split(',')
                # Perform operations on second and third parameters
                if len(params_list) > 1:
                    # Calculate the new value for the second parameter
                    #-3.375+(-90+x)
                    second_param = -3.375 + (- 90 + float(params_list[1].strip()))
                    params_list[1] = str(second_param)
                if len(params_list) > 2:
                    # Calculate the new value for the third parameter
                    third_param = 107.866 - (-80 - float(params_list[2].strip()))
                    params_list[2] = str(third_param)
                params = ','.join(params_list)
                command = "MoveJoint" if 'MoveJ' in line else "MoveCart"
            
            converted_lines.append(f"{command}({params})")
            # Add a delay line after each command, except before the 'End()' command
            if i < len(lines) - 1:
                converted_lines.append(f"Delay({delay_time})")
        elif line.startswith('Set_Speed'):
            # Ignore all Set_Speed commands
            continue
        elif line.startswith('return'):
            # Ignore all return commands
            continue
        # Skip Begin and End commands from the input as they are added manually
        elif line.startswith('Begin') or line.startswith('End'):
            continue

    # Add 'End()' at the end of every output file
    converted_lines.append("End()")

    # Ensure there is only one 'Begin()' and one 'End()' in the file
    if converted_lines.count("Begin()") > 1:
        converted_lines = [line for line in converted_lines if line != "Begin()"]
        converted_lines.insert(0, "Begin()")
    if converted_lines.count("End()") > 1:
        converted_lines = [line for line in converted_lines if line != "End()"]
        converted_lines.append("End()")

    # Write the converted commands to the output file
    with open(output_path, 'w') as file:
        for line in converted_lines:
            file.write(line + '\n')
            
# Example usage of the function
robodk_script_path = 'robodktest1.txt'  # Input RoboDK script file
output_path = 'new.txt'       # Output file for Parol6 script
convert_robodk_to_parol6(robodk_script_path, output_path)