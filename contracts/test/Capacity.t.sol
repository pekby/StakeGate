// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {StakeGate} from "../src/StakeGate.sol";
interface Clock {
    function warp(uint256 t) external;
    function deal(address u,uint256 a) external;
    function prank(address u) external;
}
contract CapacityTest {
    Clock constant vm = Clock(address(uint160(uint256(keccak256("hevm cheat code")))));
    StakeGate gate;
    uint256 constant U = 0.01 ether;
    receive() external payable {}
    function setUp() public {
        gate = new StakeGate();
        vm.deal(address(this), 1 ether);
    }
    function reject(bytes memory data,uint256 value) internal {
        (bool ok,) = address(gate).call{value:value}(data);
        require(!ok);
    }
    function testWindow() public {
        reject(abi.encodeCall(gate.deposit,()),U-1);
        gate.deposit{value:2*U-1}();
        reject(abi.encodeCall(gate.deposit,()),U);
        (uint256 amount,uint256 start,uint256 end,uint256 unlock) = gate.getBond(address(this));
        require(amount==2*U-1 && end==start+45 && unlock==start+60);
        vm.warp(end-1);
        require(gate.getCapacity(address(this))==1);
        vm.warp(end);
        require(gate.getCapacity(address(this))==0);
        vm.warp(unlock-1);
        reject(abi.encodeCall(gate.withdraw,()),0);
        vm.warp(unlock);
        vm.prank(address(99));
        reject(abi.encodeCall(gate.withdraw,()),0);
        gate.withdraw();
        require(address(this).balance==1 ether);
        reject(abi.encodeCall(gate.withdraw,()),0);
    }
    function testSplit() public {
        gate.deposit{value:10*U}();
        uint256 total;
        for(uint160 i=100;i<110;i++){
            vm.deal(address(i),U);
            vm.prank(address(i));
            gate.deposit{value:U}();
            total+=gate.getCapacity(address(i));
        }
        require(total==10 && total==gate.getCapacity(address(this)));
    }
}
