// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract StakeGate {
    struct Bond { uint192 amount; uint64 depositedAt; }
    mapping(address => Bond) private bonds;
    uint256 private constant UNIT = 0.01 ether;
    event Deposited(address indexed user, uint256 amount, uint256 depositedAt);
    event Withdrawn(address indexed user, uint256 amount);

    function deposit() external payable {
        require(msg.value >= UNIT && msg.value <= type(uint192).max, "amount");
        require(bonds[msg.sender].amount == 0, "existing bond");
        bonds[msg.sender] = Bond(uint192(msg.value), uint64(block.timestamp));
        emit Deposited(msg.sender, msg.value, block.timestamp);
    }

    function getBond(address user) external view returns
        (uint256 amount, uint256 depositedAt, uint256 accessUntil, uint256 unlockAt)
    {
        Bond memory b = bonds[user];
        if (b.amount == 0) return (0,0,0,0);
        depositedAt = b.depositedAt;
        return (b.amount, depositedAt, depositedAt + 45, depositedAt + 60);
    }

    function getCapacity(address user) external view returns (uint256) {
        Bond memory b = bonds[user];
        return block.timestamp < uint256(b.depositedAt) + 45 ? b.amount / UNIT : 0;
    }

    function withdraw() external {
        uint256 amount = bonds[msg.sender].amount;
        require(amount > 0 && block.timestamp >= uint256(bonds[msg.sender].depositedAt) + 60, "locked or empty");
        delete bonds[msg.sender];
        emit Withdrawn(msg.sender, amount);
        (bool ok,) = payable(msg.sender).call{value:amount}("");
        require(ok, "transfer");
    }
}
