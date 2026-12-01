import json
import math
import random
import re
from collections import Counter, deque
from pathlib import Path

import heapq

ROOT = Path(r"C:\xampp\htdocs\devsphere")
CATALOG = ROOT / "prisma" / "dsa-problems.json"
RNG = random.Random(20261127)
TOPICS = [
    "Arrays", "Strings", "Math", "Hashing", "Dynamic Programming", "Binary Search",
    "Stacks", "Queues", "Sorting", "Searching", "Greedy", "Recursion",
    "Backtracking", "Trees", "Graphs", "Heaps", "Linked Lists", "Sliding Window",
    "Two Pointers", "Bit Manipulation",
]
VARIANTS = 21


def fmt(value):
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (list, tuple)):
        return " ".join(fmt(item) for item in value)
    return str(value)


def line(values):
    return " ".join(str(value) for value in values)


def pick(low, high):
    return RNG.randint(low, high)


def difficulty_for(template):
    return ("EASY", "EASY", "MEDIUM", "MEDIUM", "HARD")[template - 1]


def points_for(difficulty):
    return {"EASY": 10, "MEDIUM": 20, "HARD": 30}[difficulty]


variant = 1


def add_problem(
    problems,
    topic,
    prefix,
    template,
    title,
    secondary,
    statement,
    input_format,
    output_format,
    constraints,
    hints,
    editorial,
    builder,
    explanation,
):
    global variant
    difficulty = difficulty_for(template)
    for variant in range(1, VARIANTS + 1):
        cases = []
        for index in range(4):
            input_value, expected = builder(variant, index)
            cases.append({"input": input_value, "output": fmt(expected), "hidden": index >= 2})
        problems.append({
            "slug": f"{prefix}-{template:02d}-{variant:03d}",
            "title": f"{title} #{variant:03d}",
            "difficulty": difficulty,
            "topics": [topic, *secondary],
            "statement": statement,
            "inputFormat": input_format,
            "outputFormat": output_format,
            "constraints": constraints,
            "examples": [
                {"input": case["input"], "output": case["output"], "explanation": explanation}
                for case in cases[:2]
            ],
            "hints": hints,
            "editorial": editorial,
            "points": points_for(difficulty),
            "isDaily": False,
            "cases": cases,
        })


def max_product_subarray(values):
    current_min = current_max = best = values[0]
    for value in values[1:]:
        candidates = (value, value * current_max, value * current_min)
        current_max = max(candidates)
        current_min = min(candidates)
        best = max(best, current_max)
    return best


def run_length_encode(text):
    if not text:
        return ""
    result = []
    count = 1
    for index in range(1, len(text)):
        if text[index] == text[index - 1]:
            count += 1
        else:
            result.append(f"{text[index - 1]}{count}")
            count = 1
    result.append(f"{text[-1]}{count}")
    return "".join(result)


def rotate_string(text, shift):
    shift %= len(text)
    return text[-shift:] + text[:-shift] if shift else text


def longest_common_prefix(words):
    if not words:
        return ""
    prefix = words[0]
    for word in words[1:]:
        while not word.startswith(prefix):
            prefix = prefix[:-1]
            if not prefix:
                return ""
    return prefix


def count_divisors(value):
    total = 0
    root = int(math.isqrt(value))
    for divisor in range(1, root + 1):
        if value % divisor == 0:
            total += 1 if divisor * divisor == value else 2
    return total


def is_prime(value):
    if value < 2:
        return False
    if value == 2:
        return True
    if value % 2 == 0:
        return False
    for divisor in range(3, int(math.isqrt(value)) + 1, 2):
        if value % divisor == 0:
            return False
    return True


def coin_change_ways(amount, coins):
    ways = [0] * (amount + 1)
    ways[0] = 1
    for coin in coins:
        for value in range(coin, amount + 1):
            ways[value] += ways[value - coin]
    return ways[amount]


def lis_length(values):
    tails = []
    for value in values:
        low, high = 0, len(tails)
        while low < high:
            middle = (low + high) // 2
            if tails[middle] < value:
                low = middle + 1
            else:
                high = middle
        if low == len(tails):
            tails.append(value)
        else:
            tails[low] = value
    return len(tails)


def valid_brackets(text):
    pairs = {")": "(", "]": "[", "}": "{"}
    stack = []
    for char in text:
        if char in "([{":
            stack.append(char)
        elif char in pairs:
            if not stack or stack[-1] != pairs[char]:
                return False
            stack.pop()
    return not stack


def remove_pairs(text):
    stack = []
    for char in text:
        if stack and stack[-1] == char:
            stack.pop()
        else:
            stack.append(char)
    return "".join(stack)


def postfix_eval(tokens):
    stack = []
    for token in tokens:
        if token in "+-*":
            right = stack.pop()
            left = stack.pop()
            stack.append(left + right if token == "+" else left - right if token == "-" else left * right)
        else:
            stack.append(int(token))
    return stack[0]


def josephus_last(n, k):
    queue = deque(range(n))
    while len(queue) > 1:
        for _ in range(k - 1):
            queue.append(queue.popleft())
        queue.popleft()
    return queue[0]


def inversion_count(values):
    total = 0
    for left in range(len(values)):
        for right in range(left + 1, len(values)):
            if values[left] > values[right]:
                total += 1
    return total


def assign_cookies(appetites, sizes):
    appetites = sorted(appetites)
    sizes = sorted(sizes)
    index = 0
    for size in sizes:
        if index < len(appetites) and size >= appetites[index]:
            index += 1
    return index


def min_jumps(values):
    if len(values) <= 1:
        return 0
    jumps = 0
    current_end = 0
    farthest = 0
    for index in range(len(values) - 1):
        farthest = max(farthest, index + values[index])
        if index == current_end:
            jumps += 1
            current_end = farthest
    return jumps


class TreeNode:
    def __init__(self, value):
        self.value = value
        self.left = None
        self.right = None


def build_tree(values):
    if not values or values[0] == -1:
        return None
    nodes = [TreeNode(value) if value != -1 else None for value in values]
    for index, node in enumerate(nodes):
        if not node:
            continue
        left = index * 2 + 1
        right = index * 2 + 2
        if left < len(nodes):
            node.left = nodes[left]
        if right < len(nodes):
            node.right = nodes[right]
    return nodes[0]


def tree_values(root):
    if not root:
        return []
    result = []
    queue = deque([root])
    while queue:
        node = queue.popleft()
        result.append(node.value)
        if node.left:
            queue.append(node.left)
        if node.right:
            queue.append(node.right)
    return result


def tree_count(root):
    return len(tree_values(root))


def tree_sum(root):
    return sum(tree_values(root))


def tree_depth(root):
    if not root:
        return 0
    return 1 + max(tree_depth(root.left), tree_depth(root.right))


def tree_symmetric(root):
    if not root:
        return True

    def mirror(left, right):
        if not left and not right:
            return True
        if not left or not right or left.value != right.value:
            return False
        return mirror(left.left, right.right) and mirror(left.right, right.left)

    return mirror(root.left, root.right)


def graph_from_matrix(matrix):
    adjacency = [[] for _ in matrix]
    for row in range(len(matrix)):
        for col in range(len(matrix)):
            if row != col and matrix[row][col] == 1:
                adjacency[row].append(col)
    return adjacency


def connected_components(matrix):
    adjacency = graph_from_matrix(matrix)
    seen = set()
    components = 0
    for node in range(len(matrix)):
        if node in seen:
            continue
        components += 1
        queue = deque([node])
        seen.add(node)
        while queue:
            current = queue.popleft()
            for neighbor in adjacency[current]:
                if neighbor not in seen:
                    seen.add(neighbor)
                    queue.append(neighbor)
    return components


def graph_has_cycle(matrix):
    adjacency = graph_from_matrix(matrix)
    parent = [-1] * len(matrix)

    def find(node):
        while parent[node] != -1:
            node = parent[node]
        return node

    for node in range(len(matrix)):
        for neighbor in adjacency[node]:
            if neighbor < node:
                continue
            root_a, root_b = find(node), find(neighbor)
            if root_a == root_b:
                return True
            parent[root_b] = root_a
    return False


def can_finish_courses(n, pairs):
    graph = [[] for _ in range(n)]
    indegree = [0] * n
    for prerequisite, course in pairs:
        graph[prerequisite].append(course)
        indegree[course] += 1
    queue = deque(index for index, degree in enumerate(indegree) if degree == 0)
    seen = 0
    while queue:
        node = queue.popleft()
        seen += 1
        for child in graph[node]:
            indegree[child] -= 1
            if indegree[child] == 0:
                queue.append(child)
    return seen == n


def grid_shortest_path(grid):
    rows, cols = len(grid), len(grid[0])
    if grid[0][0] != 1 or grid[rows - 1][cols - 1] != 1:
        return -1
    queue = deque([(0, 0, 0)])
    seen = {(0, 0)}
    while queue:
        row, col, distance = queue.popleft()
        if (row, col) == (rows - 1, cols - 1):
            return distance
        for next_row, next_col in ((row + 1, col), (row - 1, col), (row, col + 1), (row, col - 1)):
            if 0 <= next_row < rows and 0 <= next_col < cols and grid[next_row][next_col] == 1 and (next_row, next_col) not in seen:
                seen.add((next_row, next_col))
                queue.append((next_row, next_col, distance + 1))
    return -1


def count_islands(grid):
    if not grid or not grid[0]:
        return 0
    rows, cols = len(grid), len(grid[0])
    cells = [list(row) for row in grid]
    total = 0
    for row in range(rows):
        for col in range(cols):
            if cells[row][col] != 1:
                continue
            total += 1
            stack = [(row, col)]
            cells[row][col] = 0
            while stack:
                current_row, current_col = stack.pop()
                for next_row, next_col in ((current_row + 1, current_col), (current_row - 1, current_col), (current_row, current_col + 1), (current_row, current_col - 1)):
                    if 0 <= next_row < rows and 0 <= next_col < cols and cells[next_row][next_col] == 1:
                        cells[next_row][next_col] = 0
                        stack.append((next_row, next_col))
    return total


def list_node(values, cycle_index):
    nodes = []
    for index, value in enumerate(values):
        node = {"value": value, "next": None}
        nodes.append(node)
    for index in range(len(nodes) - 1):
        nodes[index]["next"] = nodes[index + 1]
    if 0 <= cycle_index < len(nodes):
        nodes[-1]["next"] = nodes[cycle_index]
    return nodes[0] if nodes else None


def linked_values(head):
    result = []
    seen = set()
    while head and id(head) not in seen:
        seen.add(id(head))
        result.append(head["value"])
        head = head["next"]
    return result


def linked_has_cycle(head):
    slow = head
    fast = head
    while fast and fast["next"]:
        slow = slow["next"]
        fast = fast["next"]["next"]
        if slow is fast:
            return True
    return False


def n_queens_count(n):
    positions = [-1] * n
    total = 0

    def safe(row, col):
        for previous in range(row):
            previous_col = positions[previous]
            if previous_col == col or abs(previous_col - col) == row - previous:
                return False
        return True

    def place(row):
        nonlocal total
        if row == n:
            total += 1
            return
        for col in range(n):
            if safe(row, col):
                positions[row] = col
                place(row + 1)

    place(0)
    return total


def word_search_exists(grid, word):
    rows, cols = len(grid), len(grid[0])
    directions = ((1, 0), (-1, 0), (0, 1), (0, -1))

    def search(row, col, index):
        if index == len(word):
            return True
        if row < 0 or row >= rows or col < 0 or col >= cols or grid[row][col] != word[index]:
            return False
        char = grid[row][col]
        grid[row][col] = ""
        for dr, dc in directions:
            if search(row + dr, col + dc, index + 1):
                grid[row][col] = char
                return True
        grid[row][col] = char
        return False

    return any(search(row, col, 0) for row in range(rows) for col in range(cols))


def combination_sum_count(target, candidates):
    ways = [0] * (target + 1)
    ways[0] = 1
    for candidate in candidates:
        for value in range(candidate, target + 1):
            ways[value] += ways[value - candidate]
    return ways[target]


def sliding_longest_less_equal(values, limit):
    total = 0
    current = 0
    left = 0
    for right, value in enumerate(values):
        current += value
        while current > limit:
            current -= values[left]
            left += 1
        total = max(total, right - left + 1)
    return total


def sliding_smallest_greater_equal(values, limit):
    total = len(values) + 1
    current = 0
    left = 0
    for right, value in enumerate(values):
        current += value
        while current >= limit:
            total = min(total, right - left + 1)
            current -= values[left]
            left += 1
    return 0 if total == len(values) + 1 else total


def count_divisible_windows(values, divisor):
    remainders = [0] * divisor
    remainders[0] = 1
    prefix = 0
    total = 0
    for value in values:
        prefix = (prefix + value) % divisor
        total += remainders[prefix]
        remainders[prefix] += 1
    return total


def build_array_problems(problems):
    templates = [
        (
            1, "Range Sum Query", ["Math"],
            "Given an array and two indices l and r, print the sum of elements from index l through r inclusive.",
            "Line 1: n. Line 2: n integers. Line 3: l and r.",
            "Print the inclusive range sum.", "1 <= n <= 40; 0 <= l <= r < n",
            ["Build a prefix sum array.", "Prefix sum at r + 1 minus prefix sum at l gives the range."],
            "A prefix sum array answers the range query in O(1) after O(n) preprocessing.",
        ),
        (
            2, "Maximum Adjacent Difference", [],
            "Given an array of integers, print the largest absolute difference between adjacent elements.",
            "Line 1: n. Line 2: n integers.", "Print the maximum adjacent absolute difference.",
            "2 <= n <= 50; -100 <= a[i] <= 100",
            ["Scan adjacent pairs once.", "Track the largest absolute difference."],
            "A single pass over adjacent pairs is O(n) time and O(1) space.",
        ),
        (
            3, "Left Rotation", [],
            "Given an array and k, print the array rotated k positions to the left.",
            "Line 1: n. Line 2: n integers. Line 3: k.", "Print the rotated array.",
            "1 <= n <= 40; 0 <= k < n",
            ["Use slicing or a queue.", "Normalize k with k %= n."],
            "Concatenate arr[k:] and arr[:k] for O(n) time.",
        ),
        (
            4, "Maximum Product Subarray", ["Math"],
            "Given an array of integers, print the maximum product of any contiguous non-empty subarray.",
            "Line 1: n. Line 2: n integers.", "Print the maximum product.",
            "1 <= n <= 20; -5 <= a[i] <= 5",
            ["Track minimum and maximum product ending at each index.", "A negative value can flip minimum into maximum."],
            "Maintain running minimum and maximum products and update the global best each step.",
        ),
        (
            5, "Prefix Maxima", [],
            "Given an array, print a new array where each position contains the maximum value seen from the start through that position.",
            "Line 1: n. Line 2: n integers.", "Print the prefix maxima.",
            "1 <= n <= 40; -100 <= a[i] <= 100",
            ["Keep the largest value seen so far.", "Update the running maximum at every index."],
            "A single left-to-right scan computes all prefix maxima in O(n).",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 6 + variant + case_index * 4
            values = [pick(-40, 60) for _ in range(n)]
            if template == 1:
                left = pick(0, n // 2)
                right = pick(left, n - 1)
                return f"{n}\n{line(values)}\n{left} {right}", sum(values[left:right + 1])
            if template == 2:
                return f"{n}\n{line(values)}", max(abs(values[index] - values[index - 1]) for index in range(1, n))
            if template == 3:
                shift = pick(1, n - 1)
                return f"{n}\n{line(values)}\n{shift}", values[shift:] + values[:shift]
            if template == 4:
                values = [pick(-5, 5) for _ in range(min(n, 15))]
                return f"{len(values)}\n{line(values)}", max_product_subarray(values)
            maxima = []
            current = values[0]
            for value in values:
                current = max(current, value)
                maxima.append(current)
            return f"{n}\n{line(values)}", maxima
        add_problem(problems, "Arrays", "arrays", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The output follows directly from the stated operation on the input.")


def build_string_problems(problems):
    templates = [
        (
            1, "Character Frequency", ["Hashing"],
            "Given a lowercase string and a character, print how many times the character appears.",
            "Line 1: text. Line 2: one character.", "Print the frequency.",
            "1 <= length <= 100; lowercase letters",
            ["Scan the string once.", "Increment a counter when the character matches."],
            "A linear scan counts the matching characters in O(n) time.",
        ),
        (
            2, "Alternate Case", [],
            "Given a lowercase word, print it with even indices uppercased and odd indices lowercased.",
            "A single lowercase word.", "Print the converted word.",
            "1 <= length <= 100",
            ["Use the index parity.", "Build the result character by character."],
            "Iterate once and apply the casing rule based on index parity.",
        ),
        (
            3, "Longest Common Prefix", [],
            "Given n words, print their longest common prefix. Print an empty line if none exists.",
            "Line 1: n. The next n lines each contain one word.", "Print the longest common prefix.",
            "1 <= n <= 8; 1 <= word length <= 30",
            ["Start with the first word as the candidate prefix.", "Shorten the candidate until every word starts with it."],
            "Compare the candidate prefix against every word in O(total input length).",
        ),
        (
            4, "Run Length Encoding", [],
            "Given a lowercase string, print its run-length encoding as character followed by count for each run.",
            "A single lowercase string.", "Print the encoded string.",
            "1 <= length <= 100",
            ["Scan consecutive equal characters as one run.", "Append character and run length."],
            "A single pass groups adjacent runs in O(n) time.",
        ),
        (
            5, "String Rotation Check", [],
            "Given two lowercase strings, print true if the second string is a rotation of the first.",
            "Line 1: s. Line 2: t.", "Print true or false.",
            "1 <= length <= 60; both strings have the same length",
            ["Check lengths first.", "A rotation of s is a substring of s + s."],
            "If t has the same length and appears in s concatenated with s, it is a rotation.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            length = 8 + variant + case_index * 3
            text = "".join(pick_char() for _ in range(length))
            if template == 1:
                char = text[pick(0, len(text) - 1)]
                return f"{text}\n{char}", text.count(char)
            if template == 2:
                return text, "".join(char.upper() if index % 2 == 0 else char for index, char in enumerate(text))
            if template == 3:
                count = 2 + variant % 5
                base = "".join(pick_char() for _ in range(6 + case_index))
                words = [base + "".join(pick_char() for _ in range(pick(0, 5))) for _ in range(count)]
                if case_index == 2:
                    words = [base] * count
                return f"{count}\n" + "\n".join(words), longest_common_prefix(words)
            if template == 4:
                runs = []
                for _ in range(3 + variant % 4):
                    runs.append(pick_char() * pick(1, 4))
                text = "".join(runs)
                return text, run_length_encode(text)
            shift = pick(0, len(text) - 1)
            rotated = rotate_string(text, shift)
            if case_index == 2:
                rotated = text[:-1] + pick_char()
            return f"{text}\n{rotated}", rotated in (text + text) and len(rotated) == len(text)
        add_problem(problems, "Strings", "strings", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected answer is computed from the input string or strings.")


def pick_char():
    return chr(pick(ord("a"), ord("z")))


def build_math_problems(problems):
    templates = [
        (
            1, "Greatest Common Divisor", [],
            "Given two positive integers, print their greatest common divisor.",
            "Two positive integers.", "Print the GCD.",
            "1 <= a, b <= 10^9",
            ["Use Euclid algorithm.", "gcd(a, b) = gcd(b, a % b)."],
            "Euclid algorithm runs in O(log min(a, b)) time.",
        ),
        (
            2, "Least Common Multiple", [],
            "Given two positive integers, print their least common multiple.",
            "Two positive integers.", "Print the LCM.",
            "1 <= a, b <= 10^6",
            ["lcm(a, b) = a / gcd(a, b) * b.", "Divide before multiplying to reduce overflow."],
            "Compute the GCD first, then derive the LCM with the standard identity.",
        ),
        (
            3, "Modular Power", [],
            "Given a, b and m, print a raised to b modulo m.",
            "Three integers a b m.", "Print a^b mod m.",
            "1 <= a <= 10^6; 0 <= b <= 1000; 1 <= m <= 10^6",
            ["Use fast exponentiation.", "Reduce the base modulo m at each step."],
            "Binary exponentiation computes the result in O(log b) time.",
        ),
        (
            4, "Count Divisors", [],
            "Given a positive integer, print how many positive divisors it has.",
            "One positive integer.", "Print the divisor count.",
            "1 <= n <= 10^6",
            ["Check divisors only up to the square root.", "Count a divisor pair as two unless it is the square root."],
            "Trial division up to sqrt(n) is sufficient and efficient for the limits.",
        ),
        (
            5, "Prime Check", [],
            "Given an integer, print true if it is prime.",
            "One integer.", "Print true or false.",
            "1 <= n <= 100000",
            ["Values below 2 are not prime.", "Test divisors up to the square root."],
            "Skip even numbers after handling 2 to reduce the number of checks.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            if template == 1:
                first = pick(2, 100000) * (variant + 1)
                second = pick(2, 100000) * (variant + 2)
                return f"{first} {second}", math.gcd(first, second)
            if template == 2:
                first = pick(2, 5000) + variant
                second = pick(2, 5000) + case_index
                return f"{first} {second}", math.lcm(first, second)
            if template == 3:
                base = pick(2, 1000)
                exponent = pick(1, 500) + variant
                modulus = pick(100, 100000)
                return f"{base} {exponent} {modulus}", pow(base, exponent, modulus)
            if template == 4:
                value = pick(10, 10000) + variant * 37 + case_index
                return str(value), count_divisors(value)
            value = pick(2, 10000) + variant * 13 + case_index
            return str(value), is_prime(value)
        add_problem(problems, "Math", "math", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected value is produced by the reference arithmetic computation.")


def build_hash_problems(problems):
    templates = [
        (
            1, "Target Frequency", ["Arrays"],
            "Given n integers and a target, print how many times the target appears.",
            "Line 1: n. Line 2: n integers. Line 3: target.", "Print the frequency.",
            "1 <= n <= 1000",
            ["Build a frequency map.", "A direct scan also works."],
            "A hash map answers frequency queries in O(1) average time after O(n) preprocessing.",
        ),
        (
            2, "First Repeated Value", ["Arrays"],
            "Given n integers, print the first value whose second occurrence appears earliest. Print -1 if no value repeats.",
            "Line 1: n. Line 2: n integers.", "Print the first repeated value or -1.",
            "1 <= n <= 1000",
            ["Track counts while scanning left to right.", "Return a value when its count becomes 2."],
            "A single hash-map pass finds the earliest second occurrence in O(n).",
        ),
        (
            3, "All Unique", [],
            "Given n integers, print true if all values are distinct.",
            "Line 1: n. Line 2: n integers.", "Print true or false.",
            "1 <= n <= 1000",
            ["Insert values into a set.", "Compare set size with n."],
            "A set gives O(n) average-time duplicate detection.",
        ),
        (
            4, "Most Frequent Smallest", ["Sorting"],
            "Given n integers, print the value with the highest frequency. Break ties by choosing the smallest value.",
            "Line 1: n. Line 2: n integers.", "Print the selected value.",
            "1 <= n <= 1000",
            ["Count frequencies.", "Sort keys by negative frequency then value."],
            "Frequency counting plus a deterministic tie rule gives a unique answer.",
        ),
        (
            5, "Distinct Intersection Size", ["Arrays"],
            "Given two lists, print the number of distinct values appearing in both lists.",
            "Line 1: n m. Line 2: n integers. Line 3: m integers.", "Print the intersection size.",
            "1 <= n, m <= 1000",
            ["Store the first list in a set.", "Check membership for values in the second set."],
            "Set intersection computes the distinct common values in O(n + m) average time.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 8 + variant + case_index * 3
            values = [pick(1, 20) for _ in range(n)]
            if template == 1:
                target = values[pick(0, n - 1)]
                return f"{n}\n{line(values)}\n{target}", values.count(target)
            if template == 2:
                counts = Counter()
                answer = -1
                for value in values:
                    counts[value] += 1
                    if counts[value] == 2:
                        answer = value
                        break
                return f"{n}\n{line(values)}", answer
            if template == 3:
                if case_index == 2:
                    values = list(range(n))
                return f"{n}\n{line(values)}", len(set(values)) == n
            if template == 4:
                counts = Counter(values)
                answer = min(counts, key=lambda value: (-counts[value], value))
                return f"{n}\n{line(values)}", answer
            m = 6 + variant + case_index * 2
            other = [pick(1, 20) for _ in range(m)]
            return f"{n} {m}\n{line(values)}\n{line(other)}", len(set(values) & set(other))
        add_problem(problems, "Hashing", "hashing", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected answer is derived from the frequency information in the input.")


def build_dp_problems(problems):
    templates = [
        (
            1, "Climbing With Three Steps", ["Recursion"],
            "Given n stairs, count the distinct ways to reach the top using steps of size 1, 2 or 3.",
            "One integer n.", "Print the number of ways.",
            "0 <= n <= 25",
            "ways[i] = ways[i-1] + ways[i-2] + ways[i-3].",
            "Build the recurrence from smaller stair counts up to n.",
        ),
        (
            2, "Minimum Cost Climbing", [],
            "Given n costs where cost[i] is the cost of stepping on stair i, print the minimum cost to reach beyond the last stair. You may start at index 0 or 1.",
            "Line 1: n. Line 2: n costs.", "Print the minimum cost.",
            "2 <= n <= 40; 0 <= cost[i] <= 100",
            ["Use two state variables for the last two stairs.", "You may step one or two stairs at a time."],
            "Dynamic programming keeps the cheapest cost to reach each stair.",
        ),
        (
            3, "Maximum Non Adjacent Sum", ["Arrays"],
            "Given an array of non-negative integers, print the maximum sum of elements with no two chosen elements adjacent.",
            "Line 1: n. Line 2: n integers.", "Print the maximum sum.",
            "1 <= n <= 50; 0 <= a[i] <= 100",
            ["At each index, choose take or skip.", "Keep the best result up to the previous two positions."],
            "The house-robber recurrence is take = skip_prev + value and skip = max(prev, skip_prev).",
        ),
        (
            4, "Coin Change Ways", ["Math"],
            "Given a target amount and coins 1, 2 and 5, print the number of distinct combinations that make the amount. Order does not matter.",
            "One integer amount.", "Print the number of combinations.",
            "0 <= amount <= 60",
            ["Process coin denominations one at a time.", "Update ways from left to right for each coin."],
            "Coin-first dynamic programming counts unordered combinations.",
        ),
        (
            5, "Longest Increasing Subsequence", ["Binary Search"],
            "Given n integers, print the length of the longest strictly increasing subsequence.",
            "Line 1: n. Line 2: n integers.", "Print the length.",
            "1 <= n <= 60; -100 <= a[i] <= 100",
            ["Maintain the smallest possible tail for each subsequence length.", "Use binary search to place each value."],
            "The tails array with binary search gives O(n log n) time.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 6 + variant + case_index * 4
            values = [pick(0, 100) for _ in range(n)]
            if template == 1:
                stairs = variant + case_index * 5
                ways = [0, 1, 2, 4]
                for index in range(4, stairs + 1):
                    ways.append(ways[-1] + ways[-2] + ways[-3])
                return str(stairs), ways[stairs] if stairs > 0 else 0
            if template == 2:
                previous_two = previous_one = 0
                for cost in values:
                    current = min(previous_one, previous_two) + cost
                    previous_two, previous_one = previous_one, current
                return f"{n}\n{line(values)}", min(previous_one, previous_two)
            if template == 3:
                take = skip = 0
                for value in values:
                    take, skip = skip + value, max(take, skip)
                return f"{n}\n{line(values)}", max(take, skip)
            if template == 4:
                amount = variant + case_index * 7
                return str(amount), coin_change_ways(amount, [1, 2, 5])
            values = [pick(-50, 50) for _ in range(n)]
            return f"{n}\n{line(values)}", lis_length(values)
        add_problem(problems, "Dynamic Programming", "dp", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected value comes from the dynamic programming recurrence for this problem.")


def build_binary_search_problems(problems):
    templates = [
        (
            1, "First Occurrence", ["Searching"],
            "Given a sorted array and a target, print the first index where the target appears or -1.",
            "Line 1: n. Line 2: n sorted integers. Line 3: target.", "Print the index or -1.",
            "1 <= n <= 100; sorted ascending",
            "Use binary search for lower bound.", "Verify the candidate index after the search.",
            "Binary search finds the first possible position in O(log n).",
        ),
        (
            2, "Last Occurrence", ["Searching"],
            "Given a sorted array and a target, print the last index where the target appears or -1.",
            "Line 1: n. Line 2: n sorted integers. Line 3: target.", "Print the index or -1.",
            "1 <= n <= 100; sorted ascending",
            "Use binary search for upper bound.", "Subtract one from the first position greater than target.",
            "Binary search finds the upper bound in O(log n).",
        ),
        (
            3, "Lower Bound Index", [],
            "Given a sorted array and a target, print the first index whose value is greater than or equal to target. Print n if no such index exists.",
            "Line 1: n. Line 2: n sorted integers. Line 3: target.", "Print the lower bound index.",
            "1 <= n <= 100; sorted ascending",
            "Move right when the middle value is below target.", "The final left pointer is the lower bound.",
            "Standard lower-bound binary search solves this in O(log n).",
        ),
        (
            4, "Upper Bound Index", [],
            "Given a sorted array and a target, print the first index whose value is greater than target. Print n if no such index exists.",
            "Line 1: n. Line 2: n sorted integers. Line 3: target.", "Print the upper bound index.",
            "1 <= n <= 100; sorted ascending",
            "Move right when the middle value is less than or equal to target.", "The final left pointer is the upper bound.",
            "Standard upper-bound binary search solves this in O(log n).",
        ),
        (
            5, "Mountain Peak", ["Arrays"],
            "Given a strictly increasing then strictly decreasing array, print the index of the peak element.",
            "Line 1: n. Line 2: n integers.", "Print the peak index.",
            "3 <= n <= 100; mountain array",
            "Compare the middle value with its right neighbor.", "Move left when rising and right when falling.",
            "Binary search locates the peak in O(log n).",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 8 + variant + case_index * 4
            values = sorted(pick(0, 30) for _ in range(n))
            if template == 5:
                peak = (n // 2) + variant % 3
                values = list(range(1, peak + 2)) + list(range(peak, 0, -1))[:n - peak - 1]
                return f"{len(values)}\n{line(values)}", peak
            target = values[pick(0, n - 1)] if case_index != 2 else values[0] - 1
            if template == 1:
                index = values.index(target) if target in values else -1
                return f"{n}\n{line(values)}\n{target}", index
            if template == 2:
                index = len(values) - 1 - values[::-1].index(target) if target in values else -1
                return f"{n}\n{line(values)}\n{target}", index
            if template == 3:
                index = 0
                while index < n and values[index] < target:
                    index += 1
                return f"{n}\n{line(values)}\n{target}", index
            index = 0
            while index < n and values[index] <= target:
                index += 1
            return f"{n}\n{line(values)}\n{target}", index
        add_problem(problems, "Binary Search", "binary-search", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected index is computed from the sorted input.")


def build_stack_problems(problems):
    templates = [
        (
            1, "Next Greater Element", ["Arrays"],
            "Given an array, print for each element the next greater element to its right or -1 if none exists.",
            "Line 1: n. Line 2: n integers.", "Print the next greater values.",
            "1 <= n <= 60; -100 <= a[i] <= 100",
            "Use a monotonically decreasing stack of indices.", "Resolve pending indices when a greater value appears.",
            "Each index is pushed and popped at most once, giving O(n) time.",
        ),
        (
            2, "Next Smaller Element", ["Arrays"],
            "Given an array, print for each element the next smaller element to its right or -1 if none exists.",
            "Line 1: n. Line 2: n integers.", "Print the next smaller values.",
            "1 <= n <= 60; -100 <= a[i] <= 100",
            "Use a monotonically increasing stack.", "Resolve pending indices when a smaller value appears.",
            "A monotonic stack gives linear time.",
        ),
        (
            3, "Bracket Validation", ["Strings"],
            "Given a string containing parentheses, square brackets and braces, print true if the brackets are balanced.",
            "A single bracket string.", "Print true or false.",
            "1 <= length <= 200",
            "Push opening brackets.", "A closing bracket must match the most recent opening bracket.",
            "A stack validates nesting in O(n) time.",
        ),
        (
            4, "Adjacent Pair Removal", ["Strings"],
            "Given a lowercase string, repeatedly remove adjacent equal pairs and print the resulting string.",
            "A single lowercase string.", "Print the final string.",
            "1 <= length <= 200",
            "Use a stack of characters.", "Pop when the new character matches the top.",
            "A single pass with a stack removes all pairs in O(n).",
        ),
        (
            5, "Postfix Evaluation", ["Math"],
            "Given a postfix expression with integers and operators +, - and *, print its value.",
            "A single line containing tokens separated by spaces.", "Print the evaluated value.",
            "3 <= tokens <= 25; operands from 0 to 20",
            "Push operands onto a stack.", "Pop two operands for each operator.",
            "Postfix evaluation is a linear scan with a stack.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 6 + variant + case_index * 4
            values = [pick(0, 80) for _ in range(n)]
            if template == 1:
                answer = []
                stack = []
                for value in values:
                    while stack and values[stack[-1]] < value:
                        answer[stack.pop()] = value
                    stack.append(len(answer))
                    answer.append(-1)
                while stack:
                    answer[stack.pop()] = -1
                return f"{n}\n{line(values)}", answer
            if template == 2:
                answer = [-1] * n
                stack = []
                for index, value in enumerate(values):
                    while stack and values[stack[-1]] > value:
                        answer[stack.pop()] = value
                    stack.append(index)
                return f"{n}\n{line(values)}", answer
            if template == 3:
                pairs = [("(", ")"), ("[", "]"), ("{", "}")]
                opening, closing = pairs[variant % 3]
                text = opening * (3 + case_index) + closing * (3 + case_index)
                if case_index == 2:
                    text = opening + closing + opening
                return text, valid_brackets(text)
            if template == 4:
                text = "".join(pick_char() * pick(1, 2) for _ in range(4 + variant % 3))
                return text, remove_pairs(text)
            tokens = [str(pick(1, 15)), str(pick(1, 15)), "+"]
            if variant % 2:
                tokens += [str(pick(1, 5)), "*"]
            return line(tokens), postfix_eval(tokens)
        add_problem(problems, "Stacks", "stacks", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected output is produced by the stack-based reference solution.")


def build_queue_problems(problems):
    templates = [
        (
            1, "Sliding Window Maximum", ["Sliding Window"],
            "Given an array and window size k, print the maximum value in each sliding window.",
            "Line 1: n k. Line 2: n integers.", "Print the window maxima.",
            "1 <= k <= n <= 60",
            "Use a deque of indices.", "Remove indices outside the window and smaller values from the back.",
            "A monotonic deque gives O(n) time.",
        ),
        (
            2, "Binary Numbers Generator", ["Math"],
            "Given n, print the first n positive binary numbers using queue generation.",
            "One integer n.", "Print the binary numbers.",
            "1 <= n <= 50",
            "Start with 1.", "Append current + 0 and current + 1 to the queue.",
            "Each generated value produces two children in breadth-first order.",
        ),
        (
            3, "Queue Rotation", ["Arrays"],
            "Given an array and k, rotate the array left by k positions using queue operations and print the result.",
            "Line 1: n k. Line 2: n integers.", "Print the rotated array.",
            "1 <= n <= 60; 0 <= k < n",
            "Move the first element to the back k times.", "Normalize k with k %= n.",
            "A deque rotates in O(n + k) time.",
        ),
        (
            4, "First Unique In Stream", ["Hashing"],
            "Given a lowercase string, print the first character whose count is one after the whole stream is processed, or -1.",
            "A single lowercase string.", "Print the character or -1.",
            "1 <= length <= 100",
            "Count characters first.", "Then scan left to right for count one.",
            "A frequency map plus one scan gives the first unique character.",
        ),
        (
            5, "Last Remaining After Elimination", ["Math"],
            "Given n and k, eliminate every kth person in a circular queue and print the last remaining index from 0 to n-1.",
            "Two integers n k.", "Print the last remaining index.",
            "1 <= n <= 100; 1 <= k <= 10",
            "Use a queue.", "Rotate k-1 people to the back, then remove one.",
            "The queue simulation runs in O(n * k) time.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 8 + variant + case_index * 4
            values = [pick(1, 100) for _ in range(n)]
            if template == 1:
                width = 2 + variant % 5
                maxima = [max(values[index:index + width]) for index in range(n - width + 1)]
                return f"{n} {width}\n{line(values)}", maxima
            if template == 2:
                count = 3 + variant + case_index * 2
                queue = deque(["1"])
                output = []
                while len(output) < count:
                    current = queue.popleft()
                    output.append(current)
                    queue.append(current + "0")
                    queue.append(current + "1")
                return str(count), output
            if template == 3:
                shift = pick(0, n - 1)
                return f"{n} {shift}\n{line(values)}", values[shift:] + values[:shift]
            if template == 4:
                text = "".join(pick_char() for _ in range(6 + variant + case_index * 3))
                counts = Counter(text)
                answer = next((char for char in text if counts[char] == 1), "-1")
                return text, answer
            count = 4 + variant + case_index * 3
            step = 1 + variant % 4
            return f"{count} {step}", josephus_last(count, step)
        add_problem(problems, "Queues", "queues", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected result is generated by a queue-based reference solution.")


def build_sorting_problems(problems):
    templates = [
        (
            1, "Sort Ascending", [],
            "Given n integers, print them sorted in ascending order.",
            "Line 1: n. Line 2: n integers.", "Print the sorted values.",
            "1 <= n <= 80; -100 <= a[i] <= 100",
            "Use any comparison sort.", "Sorting builtins are acceptable.",
            "Comparison sorting takes O(n log n) time.",
        ),
        (
            2, "Kth Smallest Distinct", [],
            "Given n integers and k, print the kth smallest distinct value.",
            "Line 1: n k. Line 2: n integers.", "Print the kth smallest distinct value.",
            "1 <= n <= 80; 1 <= k <= number of distinct values",
            "Remove duplicates first.", "Sort the distinct values ascending.",
            "Deduplication plus sorting gives a deterministic order statistic.",
        ),
        (
            3, "Merge Sorted Arrays", [],
            "Given two sorted arrays, print their values merged into one sorted array.",
            "Line 1: n m. Line 2: n sorted integers. Line 3: m sorted integers.", "Print the merged array.",
            "0 <= n, m <= 50",
            "Use two pointers.", "Append the smaller front value each step.",
            "Two-pointer merge runs in O(n + m).",
        ),
        (
            4, "Sort Pairs", [],
            "Given n integer pairs, sort them by first value then second value and print them flattened.",
            "Line 1: n. The next n lines each contain two integers.", "Print sorted pairs flattened as a1 b1 a2 b2 ...",
            "1 <= n <= 50",
            "Sort tuples lexicographically.", "Flatten after sorting.",
            "Tuple sorting follows the required lexicographic order.",
        ),
        (
            5, "Count Inversions", [],
            "Given n integers, print the number of inversions: pairs i < j where a[i] > a[j].",
            "Line 1: n. Line 2: n integers.", "Print the inversion count.",
            "1 <= n <= 40",
            "A brute-force pair scan works for these limits.", "Merge sort can also count inversions in O(n log n).",
            "Each inverted pair is counted exactly once.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 6 + variant + case_index * 4
            values = [pick(-50, 50) for _ in range(n)]
            if template == 1:
                return f"{n}\n{line(values)}", sorted(values)
            if template == 2:
                kth = pick(1, len(set(values)))
                return f"{n} {kth}\n{line(values)}", sorted(set(values))[kth - 1]
            if template == 3:
                first = sorted(pick(-30, 30) for _ in range(4 + variant))
                second = sorted(pick(-30, 30) for _ in range(4 + case_index))
                return f"{len(first)} {len(second)}\n{line(first)}\n{line(second)}", sorted(first + second)
            if template == 4:
                pairs = [(pick(1, 20), pick(1, 20)) for _ in range(4 + variant % 4)]
                text = "\n".join(f"{first} {second}" for first, second in pairs)
                return f"{len(pairs)}\n{text}", [value for pair in sorted(pairs) for value in pair]
            return f"{n}\n{line(values)}", inversion_count(values)
        add_problem(problems, "Sorting", "sorting", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected output is the sorted or counted result from the input values.")


def build_search_problems(problems):
    templates = [
        (
            1, "Linear Search First Index", [],
            "Given an array and a target, print the first index where the target appears or -1.",
            "Line 1: n. Line 2: n integers. Line 3: target.", "Print the first index or -1.",
            "1 <= n <= 80",
            "Scan from left to right.", "Stop at the first match.",
            "Linear search is O(n) time and O(1) space.",
        ),
        (
            2, "Unsorted Frequency", ["Hashing"],
            "Given an array and a target, print how many times the target appears.",
            "Line 1: n. Line 2: n integers. Line 3: target.", "Print the frequency.",
            "1 <= n <= 80",
            "Scan the whole array.", "Count matches.",
            "A complete scan is required for unsorted input.",
        ),
        (
            3, "Matrix Search", ["Binary Search"],
            "Given a matrix where each row and column is sorted ascending, print true if the target exists.",
            "Line 1: rows cols. Next rows lines: matrix rows. Last line: target.", "Print true or false.",
            "1 <= rows, cols <= 8; distinct values",
            "Start at the top-right corner.", "Move left when the current value is too large, otherwise down.",
            "Staircase search runs in O(rows + cols).",
        ),
        (
            4, "Minimum Value Index", [],
            "Given an array, print the index of its minimum value. If tied, print the earliest index.",
            "Line 1: n. Line 2: n integers.", "Print the index.",
            "1 <= n <= 80",
            "Track the smallest value seen.", "Use strict less-than to keep the earliest index.",
            "A single scan finds the earliest minimum in O(n).",
        ),
        (
            5, "Search Nearly Sorted Array", ["Binary Search"],
            "Given an array where every element may be swapped with an adjacent element, print the index of the target or -1.",
            "Line 1: n. Line 2: nearly sorted integers. Line 3: target.", "Print the index or -1.",
            "1 <= n <= 80; distinct values",
            "Check middle and its neighbors.", "Narrow the binary search range accordingly.",
            "Binary search over a window of three candidates gives O(log n).",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 8 + variant + case_index * 4
            values = [pick(-30, 40) for _ in range(n)]
            if template == 3:
                rows = 3 + variant % 4
                cols = 3 + case_index % 3
                base = sorted(pick(0, 20) for _ in range(rows * cols))
                matrix = [base[index * cols:(index + 1) * cols] for index in range(rows)]
                target = matrix[pick(0, rows - 1)][pick(0, cols - 1)] if case_index != 2 else 999
                text = f"{rows} {cols}\n" + "\n".join(line(row) for row in matrix) + f"\n{target}"
                return text, target in base
            if template == 5:
                values = sorted(set(values))[:n]
                target = values[pick(0, len(values) - 1)] if case_index != 2 else 999
                nearly = values[:]
                for index in range(0, len(nearly) - 1, 2):
                    if pick(0, 1):
                        nearly[index], nearly[index + 1] = nearly[index + 1], nearly[index]
                return f"{len(nearly)}\n{line(nearly)}\n{target}", nearly.index(target) if target in nearly else -1
            target = values[pick(0, n - 1)] if case_index != 2 else 999
            if template == 1:
                return f"{n}\n{line(values)}\n{target}", values.index(target) if target in values else -1
            if template == 2:
                return f"{n}\n{line(values)}\n{target}", values.count(target)
            minimum = min(values)
            return f"{n}\n{line(values)}", values.index(minimum)
        add_problem(problems, "Searching", "searching", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected answer is found by the reference search procedure.")


def build_greedy_problems(problems):
    templates = [
        (
            1, "Max Profit One Transaction", ["Arrays"],
            "Given daily prices, print the maximum profit from one buy followed by one later sell. Print 0 if no profit is possible.",
            "Line 1: n. Line 2: n prices.", "Print the maximum profit.",
            "1 <= n <= 80; 1 <= price <= 1000",
            "Track the cheapest price seen.", "Update profit with price minus cheapest.",
            "A single pass gives O(n) time.",
        ),
        (
            2, "Minimum Coins", ["Math"],
            "Given an amount, print the minimum number of coins using denominations 1, 5, 10 and 25.",
            "One integer amount.", "Print the coin count.",
            "0 <= amount <= 10000",
            "Use the largest coin that does not exceed the remainder.", "These denominations are canonical for greedy optimality.",
            "Greedy works for the standard US coin set.",
        ),
        (
            3, "Maximum Non Overlapping Intervals", ["Sorting"],
            "Given n intervals as start end pairs, print the maximum number of non-overlapping intervals. Intervals ending at time t allow a next interval starting at t.",
            "Line 1: n. Next n lines: start end.", "Print the maximum count.",
            "1 <= n <= 30; 0 <= start <= end <= 100",
            "Sort intervals by end time.", "Select each interval whose start is at least the last selected end.",
            "Earliest finish time greedy selection is optimal.",
        ),
        (
            4, "Assign Cookies", ["Sorting"],
            "Given children's appetites and cookie sizes, print the maximum number of children that can be satisfied with one cookie each.",
            "Line 1: n m. Line 2: n appetites. Line 3: m cookie sizes.", "Print the satisfied count.",
            "1 <= n, m <= 40",
            "Sort appetites and cookies.", "Give the smallest suitable cookie to the least demanding child.",
            "Greedy matching after sorting maximizes satisfied children.",
        ),
        (
            5, "Minimum Jumps To End", ["Arrays"],
            "Given an array where each value is the maximum jump length from that position, print the minimum number of jumps to reach the last index. The input is always reachable.",
            "Line 1: n. Line 2: n jump lengths.", "Print the minimum jumps.",
            "1 <= n <= 60; 0 <= a[i] <= 10",
            "Track the current jump boundary.", "Extend the farthest reachable index before the boundary ends.",
            "The jump-game greedy algorithm runs in O(n).",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 8 + variant + case_index * 4
            values = [pick(1, 100) for _ in range(n)]
            if template == 1:
                cheapest = values[0]
                best = 0
                for price in values[1:]:
                    best = max(best, price - cheapest)
                    cheapest = min(cheapest, price)
                return f"{n}\n{line(values)}", best
            if template == 2:
                original_amount = pick(0, 10000)
                amount = original_amount
                coins = [25, 10, 5, 1]
                count = 0
                for coin in coins:
                    count += amount // coin
                    amount %= coin
                return str(original_amount), count
            if template == 3:
                intervals = [(pick(0, 50), 0) for _ in range(4 + variant % 5)]
                intervals = [(start, start + pick(0, 15)) for start, _ in intervals]
                text = f"{len(intervals)}\n" + "\n".join(f"{start} {end}" for start, end in intervals)
                count = 0
                last_end = -1
                for start, end in sorted(intervals, key=lambda pair: pair[1]):
                    if start >= last_end:
                        count += 1
                        last_end = end
                return text, count
            if template == 4:
                children = [pick(1, 20) for _ in range(4 + variant % 4)]
                cookies = [pick(1, 20) for _ in range(4 + case_index + variant % 3)]
                return f"{len(children)} {len(cookies)}\n{line(children)}\n{line(cookies)}", assign_cookies(children, cookies)
            jumps = [pick(0, 4) for _ in range(n)]
            jumps[-1] = 0
            for index in range(n - 2, -1, -1):
                if jumps[index] == 0:
                    jumps[index] = 1
            return f"{n}\n{line(jumps)}", min_jumps(jumps)
        add_problem(problems, "Greedy", "greedy", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected result is computed by the greedy reference solution.")


def build_recursion_problems(problems):
    templates = [
        (
            1, "Factorial", ["Math"],
            "Given n, print n factorial.",
            "One integer n.", "Print n factorial.",
            "0 <= n <= 15",
            "Base case factorial(0) = 1.", "Recursive step multiply n by factorial(n-1).",
            "The recurrence directly defines factorial.",
        ),
        (
            2, "Digit Sum Recursive", ["Math"],
            "Given an integer, print the sum of the digits of its absolute value.",
            "One integer.", "Print the digit sum.",
            "-10^9 <= n <= 10^9",
            "Use value % 10 for the last digit.", "Recurse with value // 10.",
            "Each recursive call removes one digit.",
        ),
        (
            3, "Reverse Number", ["Math"],
            "Given a non-negative integer, print the number formed by reversing its digits, dropping leading zeros.",
            "One non-negative integer.", "Print the reversed number.",
            "0 <= n <= 10^9",
            "Peel off the last digit.", "Append it to an accumulator using base 10.",
            "The recursive construction reverses digits in O(log n).",
        ),
        (
            4, "Integer Power", ["Math"],
            "Given base and exponent, print base raised to exponent.",
            "Two integers base exponent.", "Print the power.",
            "0 <= base <= 20; 0 <= exponent <= 10",
            "Base case exponent 0 returns 1.", "Multiply by base and decrement exponent.",
            "Direct recursion mirrors the mathematical definition.",
        ),
        (
            5, "Fibonacci Recursive", ["Dynamic Programming"],
            "Given n, print the nth Fibonacci number with F(0)=0 and F(1)=1.",
            "One integer n.", "Print F(n).",
            "0 <= n <= 30",
            "Base cases are 0 and 1.", "Recurrence F(n) = F(n-1) + F(n-2).",
            "The recursive definition is straightforward; memoization improves it to O(n).",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            if template == 1:
                value = case_index + variant % 8
                return str(value), math.factorial(value)
            if template == 2:
                value = pick(-10**8, 10**8)
                return str(value), sum(int(char) for char in str(abs(value)))
            if template == 3:
                value = pick(1, 10**8)
                return str(value), int(str(value)[::-1])
            if template == 4:
                base = pick(1, 12)
                exponent = pick(0, 8)
                return f"{base} {exponent}", base ** exponent
            value = case_index + variant % 12
            first, second = 0, 1
            for _ in range(value):
                first, second = second, first + second
            return str(value), first
        add_problem(problems, "Recursion", "recursion", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected value follows the recursive definition.")


def build_backtracking_problems(problems):
    templates = [
        (
            1, "Permutation Count", ["Math"],
            "Given a string of distinct lowercase letters, print the number of distinct permutations.",
            "A single lowercase string with distinct characters.", "Print the permutation count.",
            "1 <= length <= 8",
            "Fix one character and recurse on the rest.", "The count is factorial of the length.",
            "Backtracking explores each choice, giving n! permutations.",
        ),
        (
            2, "Subset Count", [],
            "Given n, print the number of subsets of a set with n distinct elements.",
            "One integer n.", "Print the subset count.",
            "0 <= n <= 20",
            "For each element, include or exclude it.", "The count is 2^n.",
            "The binary choice per element gives 2^n subsets.",
        ),
        (
            3, "N Queens Count", [],
            "Given n, print the number of distinct solutions to place n non-attacking queens on an n by n board.",
            "One integer n.", "Print the solution count.",
            "1 <= n <= 8",
            "Place one queen per row.", "Check column and diagonal conflicts before recursion.",
            "Backtracking prunes invalid partial placements early.",
        ),
        (
            4, "Word Search Exists", ["Searching"],
            "Given a character grid and a word, print true if the word can be formed by moving horizontally or vertically without reusing a cell.",
            "Line 1: rows cols. Next rows lines: grid rows. Last line: word.", "Print true or false.",
            "2 <= rows, cols <= 5; 1 <= word length <= 6",
            "Try every starting cell.", "Recurse in four directions while marking the current cell used.",
            "Backtracking explores paths and restores cells after each attempt.",
        ),
        (
            5, "Combination Sum Count", ["Dynamic Programming"],
            "Given a target and coins 2, 3 and 5, print the number of unordered combinations that sum to the target. Coins may be reused.",
            "One integer target.", "Print the combination count.",
            "0 <= target <= 40",
            "Process coins in order to avoid counting permutations.", "Allow repeated use of the current coin.",
            "Coin-ordered recursion counts each unordered combination once.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            if template == 1:
                length = 2 + variant % 6
                text = "".join(chr(ord("a") + index) for index in range(length))
                return text, math.factorial(length)
            if template == 2:
                count = case_index + variant % 12
                return str(count), 2 ** count
            if template == 3:
                size = 4 + variant % 5
                return str(size), n_queens_count(size)
            if template == 4:
                rows, cols = 3 + variant % 3, 3 + case_index % 3
                grid = [[pick_char() for _ in range(cols)] for _ in range(rows)]
                word = "".join(pick_char() for _ in range(3))
                if case_index != 2:
                    grid[0][0] = word[0]
                    grid[0][1] = word[1]
                    grid[0][2] = word[2] if cols > 2 else word[1]
                text = f"{rows} {cols}\n" + "\n".join("".join(row) for row in grid) + f"\n{word}"
                return text, word_search_exists([list(row) for row in grid], word)
            target = case_index + variant % 15
            return str(target), combination_sum_count(target, [2, 3, 5])
        add_problem(problems, "Backtracking", "backtracking", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected count or boolean is produced by the backtracking reference solution.")


def random_tree(variant, case_index, symmetric=False):
    length = 7 + variant % 5 + case_index * 2
    values = [pick(1, 50)]
    for index in range(1, length):
        parent = (index - 1) // 2
        if values[parent] == -1:
            values.append(-1)
        else:
            values.append(pick(1, 50) if pick(0, 3) else -1)
    if symmetric:
        mirrored = values[:]
        for index in range(1, length):
            sibling = index + 1 if index % 2 == 1 else index - 1
            if sibling < length:
                mirrored[index] = mirrored[sibling]
        values = mirrored
    return values


def build_tree_problems(problems):
    templates = [
        (
            1, "Count Tree Nodes", [],
            "Given a level-order binary tree where -1 means null, print the number of nodes.",
            "Line 1: n. Line 2: n level-order values.", "Print the node count.",
            "1 <= n <= 31; -1 denotes null",
            "Build the tree using heap-style child indices.", "Count non-null nodes.",
            "Level-order indexing gives O(n) tree construction.",
        ),
        (
            2, "Maximum Tree Depth", [],
            "Given a level-order binary tree where -1 means null, print its maximum depth.",
            "Line 1: n. Line 2: n level-order values.", "Print the depth.",
            "1 <= n <= 31; -1 denotes null",
            "Depth is one plus the larger child depth.", "An empty subtree has depth 0.",
            "Recursive depth computation visits each node once.",
        ),
        (
            3, "Sum Of Tree Nodes", ["Math"],
            "Given a level-order binary tree where -1 means null, print the sum of all node values.",
            "Line 1: n. Line 2: n level-order values.", "Print the sum.",
            "1 <= n <= 31; -1 denotes null",
            "Ignore null positions.", "Add each real node value once.",
            "A breadth-first or depth-first traversal visits every node once.",
        ),
        (
            4, "Level Order Traversal", ["Queues"],
            "Given a level-order binary tree where -1 means null, print node values in level order excluding nulls.",
            "Line 1: n. Line 2: n level-order values.", "Print the level-order values.",
            "1 <= n <= 31; -1 denotes null",
            "Use a queue.", "Skip null children when enqueuing.",
            "Breadth-first traversal visits nodes level by level.",
        ),
        (
            5, "Symmetric Tree Check", ["Recursion"],
            "Given a level-order binary tree where -1 means null, print true if the tree is symmetric around its root.",
            "Line 1: n. Line 2: n level-order values.", "Print true or false.",
            "1 <= n <= 31; -1 denotes null",
            "Compare left subtree with mirrored right subtree.", "Null positions must match.",
            "Recursive mirrored comparison checks symmetry in O(n).",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            values = random_tree(variant, case_index, symmetric=(template == 5 and case_index != 2))
            root = build_tree(values)
            if template == 1:
                answer = tree_count(root)
            elif template == 2:
                answer = tree_depth(root)
            elif template == 3:
                answer = tree_sum(root)
            elif template == 4:
                answer = tree_values(root)
            else:
                answer = tree_symmetric(root)
            return f"{len(values)}\n{line(values)}", answer
        add_problem(problems, "Trees", "trees", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected answer is computed from the level-order tree description.")


def random_graph(variant, case_index):
    n = 4 + variant % 4 + case_index
    matrix = [[0] * n for _ in range(n)]
    for row in range(n):
        for col in range(row + 1, n):
            if pick(0, 3) == 0:
                matrix[row][col] = matrix[col][row] = 1
    return matrix


def build_graph_problems(problems):
    templates = [
        (
            1, "Connected Components", [],
            "Given an undirected graph adjacency matrix, print the number of connected components.",
            "Line 1: n. Next n lines: n values each, where 1 means an edge.", "Print the component count.",
            "1 <= n <= 10; matrix is symmetric",
            "Use BFS or DFS from each unvisited node.", "Ignore self-loops in the matrix.",
            "Graph traversal from every component counts components in O(n^2).",
        ),
        (
            2, "Shortest Path In Grid", ["BFS"],
            "Given a grid where 1 is open and 0 is blocked, print the shortest path length from the top-left to the bottom-right cell, or -1 if unreachable.",
            "Line 1: rows cols. Next rows lines: grid rows.", "Print the shortest path length or -1.",
            "1 <= rows, cols <= 8",
            "Use BFS.", "Each move to an adjacent open cell increases distance by one.",
            "Breadth-first search finds the shortest unweighted path.",
        ),
        (
            3, "Undirected Cycle Check", [],
            "Given an undirected graph adjacency matrix, print true if the graph contains a cycle.",
            "Line 1: n. Next n lines: n values each, where 1 means an edge.", "Print true or false.",
            "1 <= n <= 10; matrix is symmetric",
            "Use union-find.", "An edge connecting nodes already in the same component creates a cycle.",
            "Union-find detects cycles efficiently for undirected graphs.",
        ),
        (
            4, "Course Schedule", ["Topological Sort"],
            "Given n courses and prerequisite pairs, print true if all courses can be finished.",
            "Line 1: n m. Next m lines: prerequisite course.", "Print true or false.",
            "1 <= n <= 12; 0 <= m <= 40",
            "Build a directed graph and indegrees.", "Use Kahn topological sort.",
            "All courses can be finished exactly when the graph has no cycle.",
        ),
        (
            5, "Number Of Islands", ["DFS"],
            "Given a grid where 1 is land and 0 is water, print the number of connected land components.",
            "Line 1: rows cols. Next rows lines: grid rows.", "Print the island count.",
            "1 <= rows, cols <= 8",
            "Flood-fill each land component.", "Land connects only horizontally or vertically.",
            "DFS or BFS marks each island once.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            if template == 1:
                matrix = random_graph(variant, case_index)
                text = f"{len(matrix)}\n" + "\n".join(line(row) for row in matrix)
                return text, connected_components(matrix)
            if template == 3:
                matrix = random_graph(variant, case_index)
                text = f"{len(matrix)}\n" + "\n".join(line(row) for row in matrix)
                return text, graph_has_cycle(matrix)
            if template == 4:
                n = 4 + variant % 4
                pairs = [(pick(0, n - 1), pick(0, n - 1)) for _ in range(2 + case_index + variant % 3)]
                pairs = [(first, second) for first, second in pairs if first != second]
                text = f"{n} {len(pairs)}\n" + "\n".join(f"{first} {second}" for first, second in pairs)
                return text or f"{n} 0", can_finish_courses(n, pairs)
            rows, cols = 4 + variant % 4, 4 + case_index % 3
            grid = [[pick(0, 1) if pick(0, 3) else 1 for _ in range(cols)] for _ in range(rows)]
            grid[0][0] = 1
            grid[-1][-1] = 1
            text = f"{rows} {cols}\n" + "\n".join(line(row) for row in grid)
            answer = grid_shortest_path(grid) if template == 2 else count_islands(grid)
            return text, answer
        add_problem(problems, "Graphs", "graphs", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected answer is computed by the graph traversal reference solution.")


def build_heap_problems(problems):
    templates = [
        (
            1, "Kth Largest With Duplicates", ["Sorting"],
            "Given n integers and k, print the kth largest value including duplicates.",
            "Line 1: n k. Line 2: n integers.", "Print the kth largest value.",
            "1 <= n <= 80; 1 <= k <= n",
            "Use a min-heap of size k.", "Keep the k largest values seen.",
            "A size-k heap gives O(n log k) time.",
        ),
        (
            2, "K Smallest Values", ["Sorting"],
            "Given n integers and k, print the k smallest values in ascending order.",
            "Line 1: n k. Line 2: n integers.", "Print the k smallest values.",
            "1 <= n <= 80; 1 <= k <= n",
            "Use a max-heap of size k.", "Sort the final heap contents.",
            "A size-k heap keeps only the smallest candidates.",
        ),
        (
            3, "Priority Queue Simulation", [],
            "Given m operations where P x pushes x and Q removes and prints the maximum value, print one line per Q operation or -1 when empty.",
            "Line 1: m. Next m lines: P x or Q.", "Print the maximum after each Q operation.",
            "1 <= m <= 60; 0 <= x <= 100",
            "Use a max-heap.", "Negate values for Python's min-heap.",
            "Heap push and pop take O(log n).",
        ),
        (
            4, "Minimum Rope Connection Cost", ["Greedy"],
            "Given n rope lengths, print the minimum total cost to connect all ropes. The cost to connect two ropes is the sum of their lengths.",
            "Line 1: n. Line 2: n lengths.", "Print the minimum total cost.",
            "1 <= n <= 40; 1 <= length <= 100",
            "Always combine the two shortest ropes.", "Use a min-heap.",
            "Huffman-style greedy combination is optimal.",
        ),
        (
            5, "Top K Frequent", ["Hashing"],
            "Given n integers and k, print the k most frequent values sorted by frequency descending, then value ascending.",
            "Line 1: n k. Line 2: n integers.", "Print the selected values.",
            "1 <= n <= 80; 1 <= k <= number of distinct values",
            "Count frequencies.", "Use a heap or sort by the required key.",
            "The deterministic tie rule gives a unique ordering.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 8 + variant + case_index * 3
            values = [pick(1, 40) for _ in range(n)]
            if template == 1:
                kth = pick(1, n)
                return f"{n} {kth}\n{line(values)}", sorted(values, reverse=True)[kth - 1]
            if template == 2:
                kth = pick(1, n)
                return f"{n} {kth}\n{line(values)}", sorted(values)[:kth]
            if template == 3:
                operations = []
                heap = []
                output = []
                for _ in range(6 + variant % 4 + case_index * 2):
                    if pick(0, 1) or not heap:
                        value = pick(1, 100)
                        operations.append(f"P {value}")
                        heapq.heappush(heap, -value)
                    else:
                        operations.append("Q")
                        output.append(-heapq.heappop(heap) if heap else -1)
                return f"{len(operations)}\n" + "\n".join(operations), output
            if template == 4:
                ropes = [pick(1, 100) for _ in range(3 + variant % 5)]
                heap = ropes[:]
                heapq.heapify(heap)
                cost = 0
                while len(heap) > 1:
                    combined = heapq.heappop(heap) + heapq.heappop(heap)
                    cost += combined
                    heapq.heappush(heap, combined)
                return f"{len(ropes)}\n{line(ropes)}", cost
            kth = pick(1, len(set(values)))
            counts = Counter(values)
            answer = sorted(counts, key=lambda value: (-counts[value], value))[:kth]
            return f"{n} {kth}\n{line(values)}", answer
        add_problem(problems, "Heaps", "heaps", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected result is produced by the heap-based reference solution.")


def build_linked_list_problems(problems):
    templates = [
        (
            1, "Linked List Length", [],
            "Given space-separated linked list node values, print the number of nodes.",
            "Line 1: n. Line 2: n node values.", "Print the length.",
            "1 <= n <= 60",
            "Walk from the head until null.", "Count each visited node.",
            "A single traversal gives O(n) time.",
        ),
        (
            2, "Reverse Linked List", [],
            "Given space-separated linked list node values, print the values in reversed order.",
            "Line 1: n. Line 2: n node values.", "Print the reversed values.",
            "1 <= n <= 60",
            "Maintain previous, current and next pointers.", "Reverse links one node at a time.",
            "Iterative reversal is O(n) time and O(1) extra space.",
        ),
        (
            3, "Middle Node Value", [],
            "Given space-separated linked list node values, print the value of the second middle node when n is even.",
            "Line 1: n. Line 2: n node values.", "Print the middle value.",
            "1 <= n <= 60",
            "Use slow and fast pointers.", "For even n, slow stops at index n/2.",
            "Fast/slow pointers find the middle in one pass.",
        ),
        (
            4, "Cycle Detection", [],
            "Given node values and a cycle target index c, print true if the linked list has a cycle. c = -1 means no cycle.",
            "Line 1: n c. Line 2: n node values.", "Print true or false.",
            "1 <= n <= 60; -1 <= c < n",
            "Use Floyd slow and fast pointers.", "A cycle exists if the pointers meet.",
            "Floyd algorithm detects cycles in O(n) time and O(1) space.",
        ),
        (
            5, "Merge Sorted Lists", ["Sorting"],
            "Given two sorted linked lists, print the values of the merged sorted list.",
            "Line 1: n m. Line 2: n sorted values. Line 3: m sorted values.", "Print the merged values.",
            "0 <= n, m <= 50",
            "Use a dummy head.", "Append the smaller front value each step.",
            "Two-pointer merge runs in O(n + m).",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 5 + variant + case_index * 4
            values = [pick(1, 60) for _ in range(n)]
            if template == 1:
                return f"{n}\n{line(values)}", n
            if template == 2:
                return f"{n}\n{line(values)}", values[::-1]
            if template == 3:
                return f"{n}\n{line(values)}", values[n // 2]
            if template == 4:
                cycle = -1 if case_index == 2 else pick(0, n - 1)
                head = list_node(values, cycle)
                return f"{n} {cycle}\n{line(values)}", linked_has_cycle(head)
            first = sorted(pick(1, 60) for _ in range(4 + variant % 4))
            second = sorted(pick(1, 60) for _ in range(4 + case_index + variant % 3))
            return f"{len(first)} {len(second)}\n{line(first)}\n{line(second)}", sorted(first + second)
        add_problem(problems, "Linked Lists", "linked-lists", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected output is computed by walking the list nodes.")


def build_sliding_window_problems(problems):
    templates = [
        (
            1, "Maximum Window Sum", ["Queues"],
            "Given an array and window size k, print the maximum sum of any window of size k.",
            "Line 1: n k. Line 2: n integers.", "Print the maximum window sum.",
            "1 <= k <= n <= 80",
            "Compute the first window sum.", "Slide by adding the entering value and removing the leaving value.",
            "Sliding the sum gives O(n) time.",
        ),
        (
            2, "Minimum Window Sum", ["Queues"],
            "Given an array and window size k, print the minimum sum of any window of size k.",
            "Line 1: n k. Line 2: n integers.", "Print the minimum window sum.",
            "1 <= k <= n <= 80",
            "Compute the first window sum.", "Update the minimum as the window slides.",
            "Each element enters and leaves once.",
        ),
        (
            3, "Longest Window With Sum Limit", [],
            "Given positive integers and a limit, print the length of the longest contiguous subarray whose sum is at most the limit.",
            "Line 1: n limit. Line 2: n positive integers.", "Print the maximum length.",
            "1 <= n <= 80; 1 <= a[i] <= 20",
            "Move the right pointer and grow the sum.", "Shrink from the left while the sum exceeds the limit.",
            "The two-pointer window is O(n) for positive values.",
        ),
        (
            4, "Divisible Window Count", ["Math"],
            "Given integers and a divisor k, print how many contiguous subarrays have a sum divisible by k.",
            "Line 1: n k. Line 2: n integers.", "Print the count.",
            "1 <= n <= 80; 1 <= k <= 20",
            "Track prefix sums modulo k.", "Equal remainders form divisible windows.",
            "Counting remainder frequencies gives O(n + k) time.",
        ),
        (
            5, "Smallest Window With Sum Limit", [],
            "Given positive integers and a limit, print the length of the shortest contiguous subarray whose sum is at least the limit. Print 0 if none exists.",
            "Line 1: n limit. Line 2: n positive integers.", "Print the minimum length or 0.",
            "1 <= n <= 80; 1 <= a[i] <= 20",
            "Expand the right side until the sum is enough.", "Shrink from the left while minimizing length.",
            "The sliding window is O(n) for positive values.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 8 + variant + case_index * 4
            values = [pick(1, 30) for _ in range(n)]
            if template in (1, 2):
                width = 2 + variant % 5
                sums = [sum(values[index:index + width]) for index in range(n - width + 1)]
                answer = max(sums) if template == 1 else min(sums)
                return f"{n} {width}\n{line(values)}", answer
            if template == 3:
                limit = pick(20, 80)
                return f"{n} {limit}\n{line(values)}", sliding_longest_less_equal(values, limit)
            if template == 4:
                divisor = 2 + variant % 8
                signed = [pick(-20, 20) for _ in range(n)]
                return f"{n} {divisor}\n{line(signed)}", count_divisible_windows(signed, divisor)
            limit = pick(20, 80)
            return f"{n} {limit}\n{line(values)}", sliding_smallest_greater_equal(values, limit)
        add_problem(problems, "Sliding Window", "sliding-window", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected value is computed by sliding a window over the input.")


def build_two_pointer_problems(problems):
    templates = [
        (
            1, "Two Sum Sorted Indices", ["Binary Search"],
            "Given a sorted array and a target, print the indices found by the two-pointer algorithm as i j, or -1 -1 if no pair exists.",
            "Line 1: n. Line 2: sorted integers. Line 3: target.", "Print i j or -1 -1.",
            "1 <= n <= 80; sorted ascending",
            "Start pointers at both ends.", "Move left right when the sum is too small and right left when too large.",
            "Two-pointer search is O(n) on sorted input.",
        ),
        (
            2, "Remove Duplicates Length", ["Arrays"],
            "Given a sorted array, print the length after removing duplicates in place.",
            "Line 1: n. Line 2: sorted integers.", "Print the new length.",
            "1 <= n <= 80",
            "Keep a write index.", "Copy the first occurrence of each value.",
            "One pass gives O(n) time and O(1) extra space.",
        ),
        (
            3, "Palindrome Ignoring Non Letters", ["Strings"],
            "Given a line containing letters and non-letters, print true if it is a palindrome considering only letters and ignoring case.",
            "A single line.", "Print true or false.",
            "1 <= length <= 200",
            "Use two pointers from both ends.", "Skip non-letters and compare lowercase letters.",
            "Two pointers validate the palindrome in O(n).",
        ),
        (
            4, "Sorted Intersection", ["Sorting"],
            "Given two sorted arrays, print their distinct common values in ascending order.",
            "Line 1: n m. Line 2: n sorted integers. Line 3: m sorted integers.", "Print the intersection values.",
            "0 <= n, m <= 60",
            "Use two pointers.", "Skip duplicates after a match.",
            "Two-pointer intersection is O(n + m).",
        ),
        (
            5, "Sorted Squares", ["Arrays"],
            "Given a sorted array, print the squares of the values in sorted order.",
            "Line 1: n. Line 2: sorted integers.", "Print the squared values.",
            "1 <= n <= 80; -50 <= a[i] <= 50",
            "Compare squares at both ends.", "Fill the result from the back with the larger square.",
            "Two pointers produce sorted squares in O(n).",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            n = 8 + variant + case_index * 4
            values = sorted(pick(-40, 40) for _ in range(n))
            if template == 1:
                target = values[pick(0, n - 1)] + values[pick(0, n - 1)] if case_index != 2 else 999
                left, right = 0, n - 1
                answer = (-1, -1)
                while left < right:
                    total = values[left] + values[right]
                    if total == target:
                        answer = (left, right)
                        break
                    if total < target:
                        left += 1
                    else:
                        right -= 1
                return f"{n}\n{line(values)}\n{target}", answer
            if template == 2:
                return f"{n}\n{line(values)}", len(set(values))
            if template == 3:
                core = "".join(pick_char() for _ in range(6 + variant % 4))
                text = core if case_index == 2 else core + core[::-1]
                text = "#" + text + "!"
                letters = [char.lower() for char in text if char.isalpha()]
                return text, letters == letters[::-1]
            if template == 4:
                first = sorted(pick(0, 30) for _ in range(4 + variant % 4))
                second = sorted(pick(0, 30) for _ in range(4 + case_index + variant % 3))
                return f"{len(first)} {len(second)}\n{line(first)}\n{line(second)}", sorted(set(first) & set(second))
            return f"{n}\n{line(values)}", sorted(value * value for value in values)
        add_problem(problems, "Two Pointers", "two-pointers", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected result is computed by the two-pointer reference solution.")


def build_bit_problems(problems):
    templates = [
        (
            1, "Count Set Bits", ["Math"],
            "Given a non-negative integer, print the number of set bits in its binary representation.",
            "One non-negative integer.", "Print the set bit count.",
            "0 <= n <= 10^9",
            "Check the least significant bit.", "Right shift or divide by two each step.",
            "Counting bits takes O(log n) time.",
        ),
        (
            2, "Power Of Two", ["Math"],
            "Given an integer, print true if it is a power of two.",
            "One integer.", "Print true or false.",
            "1 <= n <= 10^9",
            "A positive power of two has exactly one set bit.", "Check n & (n-1).",
            "The bit trick gives O(1) time.",
        ),
        (
            3, "Single Number Among Pairs", ["Hashing"],
            "Given n integers where every value appears twice except one, print the single value.",
            "Line 1: n. Line 2: n integers.", "Print the single value.",
            "3 <= n <= 99; n is odd",
            "XOR all values.", "Paired values cancel to zero.",
            "XOR gives O(n) time and O(1) space.",
        ),
        (
            4, "Bitwise AND Of Range", ["Math"],
            "Given l and r, print the bitwise AND of all integers from l through r inclusive.",
            "Two integers l r.", "Print the AND result.",
            "0 <= l <= r <= 10^9",
            "Repeatedly clear the lowest set bit of r.", "Stop when r is at most l.",
            "Clearing bits converges quickly to the common prefix.",
        ),
        (
            5, "Missing Number With XOR", ["Arrays"],
            "Given n and n distinct integers from 0 through n with one missing value, print the missing value.",
            "Line 1: n. Line 2: n integers.", "Print the missing value.",
            "1 <= n <= 1000",
            "XOR all indices and all values.", "The remaining XOR is the missing number.",
            "XOR uses O(1) extra space and O(n) time.",
        ),
    ]
    for template, title, secondary, statement, input_format, output_format, constraints, hints, editorial, *_ in templates:
        def builder(variant, case_index, template=template):
            if template == 1:
                value = pick(0, 10**9)
                return str(value), bin(value).count("1")
            if template == 2:
                value = 2 ** pick(0, 25) if case_index != 2 else pick(3, 1000)
                return str(value), value > 0 and value & (value - 1) == 0
            if template == 3:
                pairs = [pick(1, 100) for _ in range(3 + variant % 5)]
                single = pick(101, 200)
                values = pairs + pairs + [single]
                RNG.shuffle(values)
                answer = 0
                for value in values:
                    answer ^= value
                return f"{len(values)}\n{line(values)}", answer
            if template == 4:
                left = pick(0, 1000)
                right = left + pick(1, 500)
                original_right = right
                answer = right
                while right > left:
                    right &= right - 1
                    answer = right
                return f"{left} {original_right}", answer
            n = 5 + variant + case_index * 4
            values = list(range(n + 1))
            missing = values.pop(pick(0, n))
            RNG.shuffle(values)
            return f"{n}\n{line(values)}", missing
        add_problem(problems, "Bit Manipulation", "bit-manipulation", template, title, secondary, statement,
                    input_format, output_format, constraints, hints, editorial, builder,
                    "The expected result is computed with bitwise reference operations.")


BUILDERS = [
    build_array_problems, build_string_problems, build_math_problems, build_hash_problems,
    build_dp_problems, build_binary_search_problems, build_stack_problems, build_queue_problems,
    build_sorting_problems, build_search_problems, build_greedy_problems, build_recursion_problems,
    build_backtracking_problems, build_tree_problems, build_graph_problems, build_heap_problems,
    build_linked_list_problems, build_sliding_window_problems, build_two_pointer_problems,
    build_bit_problems,
]


def main():
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    catalog = [problem for problem in catalog if not re.fullmatch(r"[a-z0-9-]+-\d{2}-\d{3}", problem["slug"])]
    existing_slugs = {problem["slug"] for problem in catalog}
    problems = []
    for builder in BUILDERS:
        builder(problems)
    for problem in problems:
        if problem["slug"] in existing_slugs:
            raise RuntimeError(f"Duplicate slug: {problem['slug']}")
    catalog.extend(problems)
    counts = Counter(topic for problem in catalog for topic in problem["topics"])
    for topic in TOPICS:
        if counts[topic] < 100:
            raise RuntimeError(f"Topic {topic} has only {counts[topic]} problems")
    slugs = [problem["slug"] for problem in catalog]
    if len(slugs) != len(set(slugs)):
        raise RuntimeError("Duplicate slugs in final catalog")
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"catalog={len(catalog)} generated={len(problems)}")
    print("topics=" + ", ".join(f"{topic}:{counts[topic]}" for topic in TOPICS))


if __name__ == "__main__":
    main()
