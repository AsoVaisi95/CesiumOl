import type React from "react";

const RadioGroup: React.FC<{
  name: string;
  options: { id: string; name: string }[];
  selected: string;
  onChange: (id: string) => void;
  showActive?: boolean;
}> = ({ name, options, selected, onChange, showActive }) => (
  <div className="space-y-2">
    {options.map((opt) => (
      <label
        key={opt.id}
        className={`flex items-center cursor-pointer p-1 rounded transition-colors
          hover:bg-gray-700
          ${selected === opt.id ? "bg-gray-700" : ""}
        `}
      >
        <input
          type="radio"
          name={name}
          checked={selected === opt.id}
          onChange={() => onChange(opt.id)}
          className="ml-3 accent-blue-400"
        />
        <span className="text-sm text-gray-200">{opt.name}</span>

        {showActive && selected === opt.id && <span className="ml-auto text-xs text-green-400">Active</span>}
      </label>
    ))}
  </div>
);

export default RadioGroup;
